import {
  createDlqPublisher,
  isPermanentDataError,
  parseEvent,
  swipeRecordedEventSchema,
  TOPIC_SWIPE_RECORDED,
} from '@tinder/shared';
import { type FastifyBaseLogger } from 'fastify';

import { kafka } from './kafka.js';
import { invalidateDeck } from './modules/deck/deck.cache.js';
import { rememberSwipe } from './modules/deck/swiped.repository.js';

const RETRY_DELAY_MS = 5_000;

const consumer = kafka.consumer({ groupId: 'api-swipe-projection' });
const dlq = createDlqPublisher(kafka);

let stopped = false;

// Локальная копия свайпов: своей таблицы swipes у API нет.
const connect = async (log: FastifyBaseLogger): Promise<void> => {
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
      const parsed = parseEvent(swipeRecordedEventSchema, raw);

      if (!parsed.ok) {
        await dlq.send(failed, parsed.reason);
        log.error({ issues: parsed.issues }, 'malformed swipe event sent to dlq');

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

// Не блокируем старт HTTP: эндпойнтам, которым Kafka не нужна, незачем её ждать.
export const startSwipeProjection = (log: FastifyBaseLogger): void => {
  void connect(log).catch((error: unknown) => {
    log.error(error, 'swipe projection failed to start, retrying');

    if (!stopped) {
      setTimeout(() => {
        startSwipeProjection(log);
      }, RETRY_DELAY_MS).unref();
    }
  });
};

export const stopSwipeProjection = async (): Promise<void> => {
  stopped = true;

  await Promise.all([consumer.disconnect(), dlq.stop()]);
};
