import { query } from '../../db.js';

export const rememberSwipe = async (
  viewerId: string,
  targetId: string,
  swipedAt: string,
): Promise<void> => {
  await query(
    `INSERT INTO swiped_profiles (viewer_id, target_id, swiped_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (viewer_id, target_id) DO NOTHING`,
    [viewerId, targetId, swipedAt],
  );
};
