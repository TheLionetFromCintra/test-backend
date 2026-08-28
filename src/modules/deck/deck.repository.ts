import { query } from '../../db/pool.js';
import { type ProfileRow } from '../profile/profile.repository.js';
import { type DeckCursor } from './deck.schemas.js';
import { type BoundingBox } from './geo.js';

export type DeckCandidateRow = Pick<
  ProfileRow,
  'user_id' | 'display_name' | 'birth_date' | 'gender' | 'bio' | 'latitude' | 'longitude'
> & { created_at: string };

export interface DeckFilters {
  viewerId: string;
  viewerGender: ProfileRow['gender'];
  viewerAge: number;
  interestedIn: ProfileRow['interested_in'];
  minAge: number;
  maxAge: number;
  box: BoundingBox | null;
  cursor: DeckCursor | null;
  limit: number;
}

export const findDeckCandidates = async (filters: DeckFilters): Promise<DeckCandidateRow[]> => {
  const conditions = [
    'p.user_id <> $1',
    "(p.interested_in = 'everyone' OR p.interested_in::text = $2)",
    'p.min_age <= $3 AND p.max_age >= $3',
    'p.birth_date <= (current_date - make_interval(years => $4))',
    'p.birth_date > (current_date - make_interval(years => $5 + 1))',
    // Уже свайпнутых в колоде быть не должно. Два отдельных NOT EXISTS вместо одного
    // с LEAST/GREATEST: так каждый попадает точно в свой индекс (swipes_pkey и
    // swipes_user_b_idx), а планировщик сам выберет hash anti-join, если свайпов много.
    `NOT EXISTS (
       SELECT 1 FROM swipes s
       WHERE s.user_a = $1 AND s.user_b = p.user_id AND s.decision_a IS NOT NULL
     )`,
    `NOT EXISTS (
       SELECT 1 FROM swipes s
       WHERE s.user_b = $1 AND s.user_a = p.user_id AND s.decision_b IS NOT NULL
     )`,
  ];
  const params: unknown[] = [
    filters.viewerId,
    filters.viewerGender,
    filters.viewerAge,
    filters.minAge,
    filters.maxAge,
  ];

  if (filters.interestedIn !== 'everyone') {
    params.push(filters.interestedIn);
    conditions.push(`p.gender::text = $${String(params.length)}`);
  }

  if (filters.box) {
    params.push(
      filters.box.minLatitude,
      filters.box.maxLatitude,
      filters.box.minLongitude,
      filters.box.maxLongitude,
    );
    const first = params.length - 3;
    conditions.push(
      `p.latitude BETWEEN $${String(first)} AND $${String(first + 1)}`,
      `p.longitude BETWEEN $${String(first + 2)} AND $${String(first + 3)}`,
    );
  }

  if (filters.cursor) {
    params.push(filters.cursor.createdAt, filters.cursor.userId);
    const first = params.length - 1;
    conditions.push(
      `(p.created_at, p.user_id) > ($${String(first)}::timestamptz, $${String(first + 1)}::uuid)`,
    );
  }

  params.push(filters.limit);

  const result = await query<DeckCandidateRow>(
    `SELECT p.user_id, p.display_name, to_char(p.birth_date, 'YYYY-MM-DD') AS birth_date,
            p.gender, p.bio, p.latitude, p.longitude, p.created_at::text AS created_at
     FROM profiles p
     WHERE ${conditions.join('\n       AND ')}
     ORDER BY p.created_at, p.user_id
     LIMIT $${String(params.length)}`,
    params,
  );

  return result.rows;
};
