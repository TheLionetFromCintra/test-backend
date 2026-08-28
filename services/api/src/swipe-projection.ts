import {
  isPermanentDataError,
  swipeRecordedEventSchema,
  TOPIC_SWIPE_RECORDED,
} from '@tinder/shared';
import { type Logger } from 'pino';

import { kafka } from './kafka.js';
import { invalidateDeck } from './modules/deck/deck.cache.js';
import { rememberSwipe } from './modules/deck/swiped.repository.js';

const consumer = kafka.consumer({ groupId: 'api-swipe-projection' });

/**
 * Держит у сервиса колоды локальную копию свайпов. Консьюмер живёт внутри API,
 * потому что проекция нужна именно колоде и никому больше.
 */
export const startSwipeProjection = async (log: Logger): Promise<void> => {
  await consumer.connect();
  await consumer.subscribe({ topic: TOPIC_SWIPE_RECORDED, fromBeginning: true });

  await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) {
        return;
      }

      const parsed = swipeRecordedEventSchema.safeParse(
        JSON.parse(message.value.toString()) as unknown,
      );

      if (!parsed.success) {
        log.error({ issues: parsed.error.issues }, 'malformed swipe event skipped');

        return;
      }

      const { viewerId, targetId, swipedAt } = parsed.data;

      try {
        await rememberSwipe(viewerId, targetId, swipedAt);
        // Карточка могла остаться в уже собранной колоде — выбрасываем её кеш.
        await invalidateDeck(viewerId);
      } catch (error) {
        if (!isPermanentDataError(error)) {
          throw error;
        }

        log.error({ viewerId, targetId, error }, 'poison swipe event skipped');
      }
    },
  });

  log.info({ topic: TOPIC_SWIPE_RECORDED }, 'swipe projection started');
};

export const stopSwipeProjection = async (): Promise<void> => {
  await consumer.disconnect();
};
