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

const log = createLogger('outbox-publisher');

let running = true;
let cleanupTimer: NodeJS.Timeout | null = null;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const publishOnce = async (): Promise<number> => {
  const rows = await claimBatch(BATCH_SIZE, LEASE_SECONDS);

  if (rows.length === 0) {
    return 0;
  }

  const ids = rows.map((row) => row.id);

  try {
    // Отправка вне транзакции: недоступная Kafka держала бы её открытой всё время
    // ретраев — с блокировками строк, занятым соединением и остановленным vacuum.
    await publishBatch(
      rows.map((row) => ({
        topic: row.topic,
        key: row.message_key,
        value: JSON.stringify(row.payload),
      })),
    );
  } catch (error) {
    await releaseFailed(ids, error instanceof Error ? error.message : String(error));

    throw error;
  }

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
