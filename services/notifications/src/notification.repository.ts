import { query } from './db.js';

export interface NotificationRow {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: Date;
}

export const insertNotification = async (
  userId: string,
  type: string,
  dedupKey: string,
  payload: Record<string, unknown>,
): Promise<boolean> => {
  const result = await query(
    `INSERT INTO notifications (user_id, type, dedup_key, payload)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, type, dedup_key) DO NOTHING`,
    [userId, type, dedupKey, JSON.stringify(payload)],
  );

  return result.rowCount === 1;
};
