import { query } from '../../db.js';

export interface PhotoRow {
  id: string;
  user_id: string;
  storage_key: string;
  position: number;
  width: number;
  height: number;
  created_at: Date;
}

export const countPhotos = async (userId: string): Promise<number> => {
  const result = await query<{ count: string }>(
    `SELECT count(*) FROM profile_photos WHERE user_id = $1`,
    [userId],
  );

  return Number(result.rows[0]?.count ?? 0);
};

export const nextPosition = async (userId: string): Promise<number> => {
  const result = await query<{ position: number | null }>(
    `SELECT min(gap) AS position FROM generate_series(0, 5) AS gap
     WHERE gap NOT IN (SELECT position FROM profile_photos WHERE user_id = $1)`,
    [userId],
  );

  return result.rows[0]?.position ?? 0;
};

export const insertPhoto = async (
  userId: string,
  storageKey: string,
  position: number,
  width: number,
  height: number,
  bytes: number,
): Promise<PhotoRow> => {
  const result = await query<PhotoRow>(
    `INSERT INTO profile_photos (user_id, storage_key, position, width, height, bytes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, user_id, storage_key, position, width, height, created_at`,
    [userId, storageKey, position, width, height, bytes],
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error('Photo insert returned no rows');
  }

  return row;
};

export const findPhotos = async (userId: string): Promise<PhotoRow[]> => {
  const result = await query<PhotoRow>(
    `SELECT id, user_id, storage_key, position, width, height, created_at
     FROM profile_photos WHERE user_id = $1 ORDER BY position`,
    [userId],
  );

  return result.rows;
};

export const findPhotoById = async (userId: string, id: string): Promise<PhotoRow | null> => {
  const result = await query<PhotoRow>(
    `SELECT id, user_id, storage_key, position, width, height, created_at
     FROM profile_photos WHERE user_id = $1 AND id = $2`,
    [userId, id],
  );

  return result.rows[0] ?? null;
};

export const findPhotoByKey = async (id: string): Promise<PhotoRow | null> => {
  const result = await query<PhotoRow>(
    `SELECT id, user_id, storage_key, position, width, height, created_at
     FROM profile_photos WHERE id = $1`,
    [id],
  );

  return result.rows[0] ?? null;
};

export const deletePhoto = async (userId: string, id: string): Promise<void> => {
  await query(`DELETE FROM profile_photos WHERE user_id = $1 AND id = $2`, [userId, id]);
};

export const findCoverPhotos = async (
  userIds: string[],
): Promise<{ user_id: string; id: string }[]> => {
  const result = await query<{ user_id: string; id: string }>(
    `SELECT DISTINCT ON (user_id) user_id, id
     FROM profile_photos
     WHERE user_id = ANY($1::uuid[])
     ORDER BY user_id, position`,
    [userIds],
  );

  return result.rows;
};
