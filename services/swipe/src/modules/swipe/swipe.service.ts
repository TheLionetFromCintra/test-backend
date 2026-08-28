import { badRequest, TOPIC_MATCH_CREATED, TOPIC_SWIPE_RECORDED } from '@tinder/shared';

import { withTransaction } from '../../db.js';
import { enqueueEvent } from '../outbox/outbox.repository.js';
import { findMatches, type MatchRow, recordSwipe } from './swipe.repository.js';
import { orderPair, type SwipeInput } from './swipe.schemas.js';

export interface SwipeResult {
  matched: boolean;
  matchedAt: Date | null;
}

/**
 * Матч отдаётся только идентификаторами: имя и bio лежат в базе сервиса профилей,
 * и join между базами невозможен. Обогащает данные тот, кто их показывает.
 */
export interface Match {
  userId: string;
  matchedAt: Date;
}

const toMatch = (row: MatchRow): Match => ({
  userId: row.user_id,
  matchedAt: row.matched_at,
});

export const swipe = async (viewerId: string, input: SwipeInput): Promise<SwipeResult> => {
  if (viewerId === input.targetUserId) {
    throw badRequest('SELF_SWIPE', 'You cannot swipe on yourself');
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

    // Событие о каждом свайпе: по нему сервис колоды строит у себя проекцию
    // «кого этот юзер уже видел» — своей таблицы swipes у него больше нет.
    await enqueueEvent(client, TOPIC_SWIPE_RECORDED, viewerId, {
      viewerId,
      targetId: input.targetUserId,
      decision: input.decision,
      swipedAt: new Date().toISOString(),
    });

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
