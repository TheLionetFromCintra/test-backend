import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { type FastifyInstance } from 'fastify';

import { closeDb } from './db.js';
import { redis } from './redis.js';
import { createTestApp, resetDatabase } from './test-support/harness.js';

describe('health', () => {
  let app: FastifyInstance;

  before(async () => {
    app = await createTestApp();
    await resetDatabase();
  });

  // Последний тест гасит пул, поэтому закрытие приложения может не пройти.
  after(() => app.close().catch(() => undefined));

  it('на живых зависимостях отдаёт 200', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json<{ status: string }>().status, 'ok');
  });

  it('не расходует лимит запросов', async () => {
    await redis.flushdb();
    await app.inject({ method: 'GET', url: '/health' });

    assert.deepEqual(await redis.keys('rl:api:*'), []);
  });

  it('при недоступной базе отдаёт 503, а не 500', async () => {
    await closeDb();

    const response = await app.inject({ method: 'GET', url: '/health' });

    assert.equal(response.statusCode, 503);
    assert.equal(response.json<{ postgres: boolean }>().postgres, false);
  });
});
