import { withTransaction } from '../../db/transaction.js';
import { TOPIC_MATCH_CREATED } from '../../kafka/client.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { enqueueEvent } from '../outbox/outbox.repository.js';
import { findProfileByUserId } from '../profile/profile.repository.js';
import { findMatches, type MatchRow, recordSwipe } from './swipe.repository.js';
import { orderPair, type SwipeInput } from './swipe.schemas.js';

export interface SwipeResult {
  matched: boolean;
  matchedAt: Date | null;
}

export interface Match {
  userId: string;
  displayName: string;
  bio: string | null;
  matchedAt: Date;
}

const toMatch = (row: MatchRow): Match => ({
  userId: row.user_id,
  displayName: row.display_name,
  bio: row.bio,
  matchedAt: row.matched_at,
});

export const swipe = async (viewerId: string, input: SwipeInput): Promise<SwipeResult> => {
  if (viewerId === input.targetUserId) {
    throw badRequest('SELF_SWIPE', 'You cannot swipe on yourself');
  }

  const target = await findProfileByUserId(input.targetUserId);

  if (!target) {
    throw notFound('PROFILE_NOT_FOUND', 'Target profile does not exist');
  }

  const pair = orderPair(viewerId, input.targetUserId);

  // Свайп и событие о матче пишутся ОДНОЙ транзакцией. Публикация в Kafka отсюда
  // убрана: невозможно атомарно записать в базу и в брокер, поэтому в базу кладём
  // и то и другое, а в Kafka событие отправит отдельный публикатор.
  const row = await withTransaction(async (client) => {
    const swipeRow = await recordSwipe(client, pair, input.decision === 'like');
    const justMatched =
      swipeRow.matched_at !== null &&
      swipeRow.matched_at.getTime() === swipeRow.updated_at.getTime();

    if (justMatched && swipeRow.matched_at) {
      await enqueueEvent(client, TOPIC_MATCH_CREATED, `${pair.userA}:${pair.userB}`, {
        matchId: `${pair.userA}:${pair.userB}`,
        users: [pair.userA, pair.userB],
        matchedAt: swipeRow.matched_at.toISOString(),
      });
    }

    return swipeRow;
  });

  return {
    matched: row.matched_at !== null,
    matchedAt: row.matched_at,
  };
};

export const getMatches = async (userId: string, limit: number): Promise<Match[]> => {
  const rows = await findMatches(userId, limit);

  return rows.map(toMatch);
};
