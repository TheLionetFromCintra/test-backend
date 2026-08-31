import { createLogger } from '@tinder/shared';
import { onShutdown } from '@tinder/shared';

import { env } from './config/env.js';
import { closeDb, withTransaction } from './db.js';
import { publishBatch, startProducer, stopProducer } from './kafka-producer.js';
import {
  claimBatch,
  deletePublishedBatch,
  markPublished,
  releaseFailed,
} from './modules/outbox/outbox.repository.js';

const BATCH_SIZE = 100;
const IDLE_DELAY_MS = 500;
const CLEANUP_BATCH_SIZE = 1000;
// Столько строка считается взятой: не отправил и не отпустил — значит умер.
const LEASE_SECONDS = 60;
// После стольких непоправимых отказов строка паркуется и ждёт человека.
const MAX_ATTEMPTS = 5;

const log = createLogger('outbox-publisher');

let running = true;
let cleanupTimer: NodeJS.Timeout | null = null;
let batchSize = BATCH_SIZE;

// kafkajs сам помечает непоправимое: кривой топик, слишком большое сообщение.
const isPermanent = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'retriable' in error && error.retriable === false;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const publishOnce = async (): Promise<number> => {
  const rows = await claimBatch(batchSize, LEASE_SECONDS, MAX_ATTEMPTS);

  if (rows.length === 0) {
    return 0;
  }

  const ids = rows.map((row) => row.id);

  try {
    // Вне транзакции: иначе недоступная Kafka держит её открытой всё время ретраев.
    await publishBatch(
      rows.map((row) => ({
        topic: row.topic,
        key: row.message_key,
        value: JSON.stringify(row.payload),
      })),
    );
  } catch (error) {
    const permanent = isPermanent(error);
    // В упавшем батче виноватого не видно — вешаем отказ только на одиночную строку.
    const released = await releaseFailed(
      ids,
      error instanceof Error ? error.message : String(error),
      permanent && rows.length === 1,
    );
    const parked = released.filter((row) => row.attempts >= MAX_ATTEMPTS).map((row) => row.id);

    if (parked.length > 0) {
      log.error({ ids: parked }, 'events parked after too many attempts');
    }

    // Дальше по одной: иначе отравленная строка утаскивает в отказ весь батч.
    if (permanent) {
      batchSize = 1;
    }

    throw error;
  }

  batchSize = BATCH_SIZE;
  await markPublished(ids);
  log.info({ count: rows.length }, 'events published');

  return rows.length;
};

const cleanupOnce = async (): Promise<number> => {
  let total = 0;

  for (;;) {
    const deleted = await withTransaction((client) =>
      deletePublishedBatch(client, env.outboxRetentionDays, CLEANUP_BATCH_SIZE),
    );

    total += deleted;

    if (deleted < CLEANUP_BATCH_SIZE || !running) {
      break;
    }
  }

  if (total > 0) {
    log.info({ total, olderThanDays: env.outboxRetentionDays }, 'published events cleaned up');
  }

  return total;
};

const startCleanup = (): NodeJS.Timeout => {
  const timer = setInterval(() => {
    cleanupOnce().catch((error: unknown) => {
      log.error(error, 'cleanup failed');
    });
  }, env.outboxCleanupIntervalMs);

  timer.unref();

  return timer;
};

const run = async (): Promise<void> => {
  await startProducer();
  cleanupTimer = startCleanup();
  await cleanupOnce();

  log.info({ batchSize: BATCH_SIZE, retentionDays: env.outboxRetentionDays }, 'publisher started');

  while (running) {
    try {
      const published = await publishOnce();

      if (published === 0) {
        await sleep(IDLE_DELAY_MS);
      }
    } catch (error) {
      log.error(error, 'publish failed, retrying');
      await sleep(IDLE_DELAY_MS * 4);
    }
  }
};

onShutdown(log, () => {
  running = false;

  if (cleanupTimer) {
    clearInterval(cleanupTimer);
  }

  return Promise.all([stopProducer(), closeDb()]);
});

await run();
