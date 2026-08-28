import { closePool } from './db/pool.js';
import { withTransaction } from './db/transaction.js';
import { publishBatch, startProducer, stopProducer } from './kafka/producer.js';
import { createLogger } from './lib/logger.js';
import { onShutdown } from './lib/shutdown.js';
import {
  lockUnpublishedBatch,
  markFailed,
  markPublished,
} from './modules/outbox/outbox.repository.js';

const BATCH_SIZE = 100;
const IDLE_DELAY_MS = 500;

const log = createLogger('outbox-publisher');

let running = true;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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
      await markFailed(client, ids, error instanceof Error ? error.message : String(error));

      throw error;
    }

    await markPublished(client, ids);
    log.info({ count: rows.length }, 'events published');

    return rows.length;
  });

const run = async (): Promise<void> => {
  await startProducer();
  log.info({ batchSize: BATCH_SIZE }, 'publisher started');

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

  return Promise.all([stopProducer(), closePool()]);
});

await run();
