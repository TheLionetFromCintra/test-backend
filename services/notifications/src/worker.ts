import { TOPIC_MATCH_CREATED } from '@tinder/shared';
import { type MatchCreatedEvent, matchCreatedEventSchema } from '@tinder/shared';
import { createLogger } from '@tinder/shared';
import { isPermanentDataError } from '@tinder/shared';
import { onShutdown } from '@tinder/shared';

import { env } from './config/env.js';
import { closeDb } from './db.js';
import { kafka } from './kafka.js';
import { insertNotification } from './notification.repository.js';

const log = createLogger('notification-worker');

const consumer = kafka.consumer({ groupId: env.kafkaGroupId });

/** Заглушка вместо APNs/FCM: в реальном сервисе здесь был бы вызов внешнего API. */
const sendPush = (userId: string, title: string): void => {
  log.info({ userId, title }, 'push sent');
};

const handleMatchCreated = async (event: MatchCreatedEvent): Promise<void> => {
  for (const userId of event.users) {
    const partnerId = event.users.find((id) => id !== userId) ?? userId;

    const created = await insertNotification(userId, 'match', event.matchId, {
      partnerId,
      matchedAt: event.matchedAt,
    });

    if (created) {
      sendPush(userId, 'Вы кому-то понравились!');
    } else {
      log.debug({ userId, matchId: event.matchId }, 'duplicate event skipped');
    }
  }
};

const run = async (): Promise<void> => {
  await consumer.connect();
  await consumer.subscribe({ topic: TOPIC_MATCH_CREATED, fromBeginning: true });

  log.info({ topic: TOPIC_MATCH_CREATED, groupId: env.kafkaGroupId }, 'worker started');

  await consumer.run({
    eachMessage: async ({ message, partition }) => {
      if (!message.value) {
        return;
      }

      const context = { partition, offset: message.offset };
      const parsed = matchCreatedEventSchema.safeParse(
        JSON.parse(message.value.toString()) as unknown,
      );

      // Сообщение неизвестной формы обработать невозможно ни сейчас, ни при повторе.
      // Пропускаем его, иначе оно навсегда заблокирует свою партицию.
      if (!parsed.success) {
        log.error({ ...context, issues: parsed.error.issues }, 'malformed event skipped');

        return;
      }

      log.debug({ ...context, matchId: parsed.data.matchId }, 'event received');

      try {
        await handleMatchCreated(parsed.data);
      } catch (error) {
        if (!isPermanentDataError(error)) {
          // Временный сбой (база недоступна, дедлок) — пробрасываем, kafkajs повторит.
          throw error;
        }

        log.error({ ...context, matchId: parsed.data.matchId, error }, 'poison message skipped');
      }
    },
  });
};

onShutdown(log, () => Promise.all([consumer.disconnect(), closeDb()]));

await run();
