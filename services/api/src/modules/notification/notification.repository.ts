import { query } from '../../db.js';

export interface NotificationRow {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: Date;
}

export const findNotifications = async (
  userId: string,
  limit: number,
): Promise<NotificationRow[]> => {
  const result = await query<NotificationRow>(
    `SELECT id, type, payload, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit],
  );

  return result.rows;
};
