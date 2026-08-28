import type pg from 'pg';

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

export const lockUnpublishedBatch = async (
  client: pg.PoolClient,
  limit: number,
): Promise<OutboxRow[]> => {
  const result = await client.query<OutboxRow>(
    `SELECT id, topic, message_key, payload
     FROM outbox
     WHERE published_at IS NULL
     ORDER BY id
     LIMIT $1
     FOR UPDATE SKIP LOCKED`,
    [limit],
  );

  return result.rows;
};

export const markPublished = async (client: pg.PoolClient, ids: string[]): Promise<void> => {
  await client.query(`UPDATE outbox SET published_at = now() WHERE id = ANY($1::bigint[])`, [ids]);
};

export const markFailed = async (
  client: pg.PoolClient,
  ids: string[],
  error: string,
): Promise<void> => {
  await client.query(
    `UPDATE outbox SET attempts = attempts + 1, last_error = $2 WHERE id = ANY($1::bigint[])`,
    [ids, error.slice(0, 500)],
  );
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
