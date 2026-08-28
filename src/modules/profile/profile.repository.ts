import { query } from '../../db/pool.js';
import { type UpsertProfileInput } from './profile.schemas.js';

export interface ProfileRow {
  user_id: string;
  display_name: string;
  birth_date: string;
  gender: 'male' | 'female' | 'other';
  interested_in: 'male' | 'female' | 'everyone';
  bio: string | null;
  latitude: number | null;
  longitude: number | null;
  min_age: number;
  max_age: number;
  search_radius_km: number;
  created_at: Date;
  updated_at: Date;
}

const RETURNING = `
  user_id, display_name, to_char(birth_date, 'YYYY-MM-DD') AS birth_date,
  gender, interested_in, bio, latitude, longitude,
  min_age, max_age, search_radius_km, created_at, updated_at
`;

export const upsertProfile = async (
  userId: string,
  input: UpsertProfileInput,
): Promise<ProfileRow> => {
  const result = await query<ProfileRow>(
    `INSERT INTO profiles (
       user_id, display_name, birth_date, gender, interested_in, bio, latitude, longitude,
       min_age, max_age, search_radius_km
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (user_id) DO UPDATE SET
       display_name  = EXCLUDED.display_name,
       birth_date    = EXCLUDED.birth_date,
       gender        = EXCLUDED.gender,
       interested_in = EXCLUDED.interested_in,
       bio           = EXCLUDED.bio,
       latitude      = EXCLUDED.latitude,
       longitude     = EXCLUDED.longitude,
       min_age       = EXCLUDED.min_age,
       max_age       = EXCLUDED.max_age,
       search_radius_km = EXCLUDED.search_radius_km,
       updated_at    = now()
     RETURNING ${RETURNING}`,
    [
      userId,
      input.displayName,
      input.birthDate,
      input.gender,
      input.interestedIn,
      input.bio ?? null,
      input.latitude ?? null,
      input.longitude ?? null,
      input.minAge,
      input.maxAge,
      input.searchRadiusKm,
    ],
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error('Profile upsert returned no rows');
  }

  return row;
};

export const findProfileByUserId = async (userId: string): Promise<ProfileRow | null> => {
  const result = await query<ProfileRow>(`SELECT ${RETURNING} FROM profiles WHERE user_id = $1`, [
    userId,
  ]);

  return result.rows[0] ?? null;
};
