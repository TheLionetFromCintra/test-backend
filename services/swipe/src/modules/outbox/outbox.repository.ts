import type pg from 'pg';

import { query } from '../../db.js';

export interface OutboxRow {
  id: string;
  topic: string;
  message_key: string;
  payload: Record<string, unknown>;
}

export const enqueueEvent = async (
  client: pg.PoolClient,
  topic: string,
  messageKey: string,
  payload: Record<string, unknown>,
): Promise<void> => {
  await client.query(`INSERT INTO outbox (topic, message_key, payload) VALUES ($1, $2, $3)`, [
    topic,
    messageKey,
    JSON.stringify(payload),
  ]);
};

// Помечаем взятыми и отпускаем транзакцию; протухший захват вернёт строку в работу.
export const claimBatch = async (
  limit: number,
  leaseSeconds: number,
  maxAttempts: number,
): Promise<OutboxRow[]> => {
  const result = await query<OutboxRow>(
    `UPDATE outbox SET claimed_at = now()
     WHERE id IN (
       SELECT id
       FROM outbox
       WHERE published_at IS NULL
         AND attempts < $3
         AND (claimed_at IS NULL OR claimed_at < now() - make_interval(secs => $2))
       ORDER BY id
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id, topic, message_key, payload`,
    [limit, leaseSeconds, maxAttempts],
  );

  return result.rows;
};

export const markPublished = async (ids: string[]): Promise<void> => {
  await query(`UPDATE outbox SET published_at = now() WHERE id = ANY($1::bigint[])`, [ids]);
};

// blame — виноватый известен: только тогда строка тратит попытку и получает ошибку.
export const releaseFailed = async (
  ids: string[],
  error: string,
  blame: boolean,
): Promise<{ id: string; attempts: number }[]> => {
  const result = await query<{ id: string; attempts: number }>(
    `UPDATE outbox
     SET attempts = attempts + CASE WHEN $3 THEN 1 ELSE 0 END,
         last_error = CASE WHEN $3 THEN $2 ELSE last_error END,
         claimed_at = NULL
     WHERE id = ANY($1::bigint[])
     RETURNING id, attempts`,
    [ids, error.slice(0, 500), blame],
  );

  return result.rows;
};

// Удаляем пачками: один DELETE на миллион строк держит долгую блокировку и раздувает WAL.
export const deletePublishedBatch = async (
  client: pg.PoolClient,
  olderThanDays: number,
  limit: number,
): Promise<number> => {
  const result = await client.query(
    `DELETE FROM outbox
     WHERE id IN (
       SELECT id FROM outbox
       WHERE published_at < now() - make_interval(days => $1)
       ORDER BY id
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )`,
    [olderThanDays, limit],
  );

  return result.rowCount ?? 0;
};
