import { createLogger } from '@tinder/shared';
import { onShutdown } from '@tinder/shared';

import { env } from './config/env.js';
import { closeDb, withTransaction } from './db.js';
import { publishBatch, startProducer, stopProducer } from './kafka-producer.js';
import {
  deletePublishedBatch,
  lockUnpublishedBatch,
  markFailed,
  markPublished,
} from './modules/outbox/outbox.repository.js';

const BATCH_SIZE = 100;
const IDLE_DELAY_MS = 500;
const CLEANUP_BATCH_SIZE = 1000;

const log = createLogger('outbox-publisher');

let running = true;
let cleanupTimer: NodeJS.Timeout | null = null;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Несёт id наружу: отметить строки провалившимися можно только после отката транзакции.
class PublishFailed extends Error {
  constructor(
    readonly ids: string[],
    readonly reason: string,
  ) {
    super(reason);
    this.name = 'PublishFailed';
  }
}

const publishOnce = async (): Promise<number> =>
  withTransaction(async (client) => {
    const rows = await lockUnpublishedBatch(client, BATCH_SIZE);

    if (rows.length === 0) {
      return 0;
    }

    const ids = rows.map((row) => row.id);

    try {
      await publishBatch(
        rows.map((row) => ({
          topic: row.topic,
          key: row.message_key,
          value: JSON.stringify(row.payload),
        })),
      );
    } catch (error) {
      throw new PublishFailed(ids, error instanceof Error ? error.message : String(error));
    }

    await markPublished(client, ids);
    log.info({ count: rows.length }, 'events published');

    return rows.length;
  });

const recordFailure = async (failure: PublishFailed): Promise<void> => {
  try {
    await withTransaction((client) => markFailed(client, failure.ids, failure.reason));
  } catch (error) {
    log.error(error, 'attempt counter not updated');
  }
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
      if (error instanceof PublishFailed) {
        await recordFailure(error);
      }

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
