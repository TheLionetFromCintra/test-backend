import { TOPIC_MATCH_CREATED } from '@tinder/shared';
import { type MatchCreatedEvent, matchCreatedEventSchema } from '@tinder/shared';
import { createDlqPublisher } from '@tinder/shared';
import { createLogger } from '@tinder/shared';
import { isPermanentDataError } from '@tinder/shared';
import { onShutdown } from '@tinder/shared';

import { env } from './config/env.js';
import { closeDb } from './db.js';
import { kafka } from './kafka.js';
import { insertNotification } from './notification.repository.js';

const log = createLogger('notification-worker');

const consumer = kafka.consumer({ groupId: env.kafkaGroupId });
const dlq = createDlqPublisher(kafka);

// Заглушка вместо APNs/FCM.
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
  await dlq.start();
  await consumer.connect();
  await consumer.subscribe({ topic: TOPIC_MATCH_CREATED, fromBeginning: true });

  log.info({ topic: TOPIC_MATCH_CREATED, groupId: env.kafkaGroupId }, 'worker started');

  await consumer.run({
    eachMessage: async ({ message, partition }) => {
      if (!message.value) {
        return;
      }

      const raw = message.value.toString();
      const context = { partition, offset: message.offset };
      const failed = {
        topic: TOPIC_MATCH_CREATED,
        partition,
        offset: message.offset,
        key: message.key?.toString() ?? null,
        value: raw,
      };
      const parsed = matchCreatedEventSchema.safeParse(JSON.parse(raw) as unknown);

      // Иначе неразбираемое сообщение навсегда заблокирует партицию.
      if (!parsed.success) {
        await dlq.send(failed, `malformed event: ${parsed.error.message}`);
        log.error({ ...context, issues: parsed.error.issues }, 'malformed event sent to dlq');

        return;
      }

      log.debug({ ...context, matchId: parsed.data.matchId }, 'event received');

      try {
        await handleMatchCreated(parsed.data);
      } catch (error) {
        if (!isPermanentDataError(error)) {
          // Временный сбой — kafkajs повторит.
          throw error;
        }

        await dlq.send(failed, error instanceof Error ? error.message : String(error));
        log.error(
          { ...context, matchId: parsed.data.matchId, error },
          'poison message sent to dlq',
        );
      }
    },
  });
};

onShutdown(log, () => Promise.all([consumer.disconnect(), dlq.stop(), closeDb()]));

await run();
