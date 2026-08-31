import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { closeDb, pool, query } from './db.js';

describe('пул соединений', () => {
  after(() => closeDb());

  it('обрыв простаивающего соединения не роняет процесс', async () => {
    const warm = await Promise.all([1, 2, 3].map(() => pool.connect()));

    for (const client of warm) {
      client.release();
    }

    await query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = current_database() AND pid <> pg_backend_pid()`,
    );

    await new Promise((resolve) => setTimeout(resolve, 300));

    assert.equal((await query<{ n: number }>('SELECT 1 AS n')).rows[0]?.n, 1);
  });
});
