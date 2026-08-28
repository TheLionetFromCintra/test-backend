import {
  createDlqPublisher,
  isPermanentDataError,
  swipeRecordedEventSchema,
  TOPIC_SWIPE_RECORDED,
} from '@tinder/shared';
import { type Logger } from 'pino';

import { kafka } from './kafka.js';
import { invalidateDeck } from './modules/deck/deck.cache.js';
import { rememberSwipe } from './modules/deck/swiped.repository.js';

const consumer = kafka.consumer({ groupId: 'api-swipe-projection' });
const dlq = createDlqPublisher(kafka);

// Локальная копия свайпов: своей таблицы swipes у API нет.
export const startSwipeProjection = async (log: Logger): Promise<void> => {
  await dlq.start();
  await consumer.connect();
  await consumer.subscribe({ topic: TOPIC_SWIPE_RECORDED, fromBeginning: true });

  await consumer.run({
    eachMessage: async ({ message, partition }) => {
      if (!message.value) {
        return;
      }

      const raw = message.value.toString();
      const failed = {
        topic: TOPIC_SWIPE_RECORDED,
        partition,
        offset: message.offset,
        key: message.key?.toString() ?? null,
        value: raw,
      };
      const parsed = swipeRecordedEventSchema.safeParse(JSON.parse(raw) as unknown);

      if (!parsed.success) {
        await dlq.send(failed, `malformed event: ${parsed.error.message}`);
        log.error({ issues: parsed.error.issues }, 'malformed swipe event sent to dlq');

        return;
      }

      const { viewerId, targetId, swipedAt } = parsed.data;

      try {
        await rememberSwipe(viewerId, targetId, swipedAt);
        await invalidateDeck(viewerId);
      } catch (error) {
        if (!isPermanentDataError(error)) {
          throw error;
        }

        await dlq.send(failed, error instanceof Error ? error.message : String(error));
        log.error({ viewerId, targetId, error }, 'poison swipe event sent to dlq');
      }
    },
  });

  log.info({ topic: TOPIC_SWIPE_RECORDED }, 'swipe projection started');
};

export const stopSwipeProjection = async (): Promise<void> => {
  await Promise.all([consumer.disconnect(), dlq.stop()]);
};
