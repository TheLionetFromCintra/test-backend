import { query } from '../../db.js';
import { type ProfileRow } from '../profile/profile.repository.js';
import { type DeckCursor } from './deck.schemas.js';

export type DeckCandidateRow = Pick<
  ProfileRow,
  'user_id' | 'display_name' | 'birth_date' | 'gender' | 'bio' | 'latitude' | 'longitude'
> & { created_at: string; distance_km: number | null };

export interface DeckFilters {
  viewerId: string;
  viewerGender: ProfileRow['gender'];
  viewerAge: number;
  interestedIn: ProfileRow['interested_in'];
  minAge: number;
  maxAge: number;
  location: { latitude: number; longitude: number; radiusKm: number } | null;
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
    // Фильтр по локальной проекции: таблица swipes в другом сервисе.
    `NOT EXISTS (
       SELECT 1 FROM swiped_profiles sp
       WHERE sp.viewer_id = $1 AND sp.target_id = p.user_id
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

  let distanceSelect = 'NULL::float8 AS distance_km';

  if (filters.location) {
    params.push(
      filters.location.longitude,
      filters.location.latitude,
      filters.location.radiusKm * 1000,
    );
    const lon = params.length - 2;
    const point = `ST_SetSRID(ST_MakePoint($${String(lon)}, $${String(lon + 1)}), 4326)::geography`;

    // ST_DWithin считает по сфере, поэтому это настоящий круг, а не прямоугольник.
    conditions.push(`ST_DWithin(p.location, ${point}, $${String(lon + 2)})`);
    distanceSelect = `round((ST_Distance(p.location, ${point}) / 1000)::numeric, 1)::float8 AS distance_km`;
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
            p.gender, p.bio, p.latitude, p.longitude, p.created_at::text AS created_at,
            ${distanceSelect}
     FROM profiles p
     WHERE ${conditions.join('\n       AND ')}
     ORDER BY p.created_at, p.user_id
     LIMIT $${String(params.length)}`,
    params,
  );

  return result.rows;
};
