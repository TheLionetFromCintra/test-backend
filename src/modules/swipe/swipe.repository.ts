import type pg from 'pg';

import { query } from '../../db/pool.js';
import { type OrderedPair } from './swipe.schemas.js';

export interface SwipeRow {
  decision_a: boolean | null;
  decision_b: boolean | null;
  matched_at: Date | null;
  updated_at: Date;
}

export const recordSwipe = async (
  client: pg.PoolClient,
  pair: OrderedPair,
  liked: boolean,
): Promise<SwipeRow> => {
  const decisionA = pair.viewerIsA ? liked : null;
  const decisionB = pair.viewerIsA ? null : liked;

  const result = await client.query<SwipeRow>(
    `INSERT INTO swipes (user_a, user_b, decision_a, decision_b)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_a, user_b) DO UPDATE SET
       decision_a = COALESCE(EXCLUDED.decision_a, swipes.decision_a),
       decision_b = COALESCE(EXCLUDED.decision_b, swipes.decision_b),
       matched_at = CASE
         WHEN COALESCE(EXCLUDED.decision_a, swipes.decision_a)
          AND COALESCE(EXCLUDED.decision_b, swipes.decision_b)
         THEN COALESCE(swipes.matched_at, now())
         ELSE swipes.matched_at
       END,
       updated_at = now()
     RETURNING decision_a, decision_b, matched_at, updated_at`,
    [pair.userA, pair.userB, decisionA, decisionB],
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error('Swipe upsert returned no rows');
  }

  return row;
};

export interface MatchRow {
  user_id: string;
  display_name: string;
  bio: string | null;
  matched_at: Date;
}

export const findMatches = async (userId: string, limit: number): Promise<MatchRow[]> => {
  const result = await query<MatchRow>(
    `SELECT
       CASE WHEN s.user_a = $1 THEN s.user_b ELSE s.user_a END AS user_id,
       p.display_name,
       p.bio,
       s.matched_at
     FROM swipes s
     JOIN profiles p
       ON p.user_id = CASE WHEN s.user_a = $1 THEN s.user_b ELSE s.user_a END
     WHERE (s.user_a = $1 OR s.user_b = $1)
       AND s.matched_at IS NOT NULL
     ORDER BY s.matched_at DESC
     LIMIT $2`,
    [userId, limit],
  );

  return result.rows;
};
