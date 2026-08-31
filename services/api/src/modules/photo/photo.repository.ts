import type pg from 'pg';

import { query, withTransaction } from '../../db.js';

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

// Свободная позиция ищется и занимается одним запросом под блокировкой строки
// пользователя: тремя отдельными запросами параллельные загрузки берут одну и ту
// же позицию и падают на UNIQUE (user_id, position). Null — свободных не осталось.
export const insertPhoto = async (
  userId: string,
  storageKey: string,
  maxPhotos: number,
  width: number,
  height: number,
  bytes: number,
): Promise<PhotoRow | null> =>
  withTransaction(async (client) => {
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);

    const result = await client.query<PhotoRow>(
      `INSERT INTO profile_photos (user_id, storage_key, position, width, height, bytes)
       SELECT $1, $2, free.position, $4, $5, $6
       FROM (
         SELECT min(slot) AS position
         FROM generate_series(0, $3::int - 1) AS slot
         WHERE slot NOT IN (SELECT position FROM profile_photos WHERE user_id = $1)
       ) free
       WHERE free.position IS NOT NULL
       RETURNING id, user_id, storage_key, position, width, height, created_at`,
      [userId, storageKey, maxPhotos, width, height, bytes],
    );

    return result.rows[0] ?? null;
  });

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

export const deletePhoto = async (
  client: pg.PoolClient,
  userId: string,
  id: string,
): Promise<void> => {
  await client.query(`DELETE FROM profile_photos WHERE user_id = $1 AND id = $2`, [userId, id]);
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
