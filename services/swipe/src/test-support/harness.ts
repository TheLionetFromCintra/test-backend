import { randomUUID } from 'node:crypto';

import { type FastifyInstance } from 'fastify';

import { buildApp } from '../app.js';
import { query } from '../db.js';
import { redis } from '../redis.js';

export const createTestApp = async (): Promise<FastifyInstance> => buildApp();

export const resetDatabase = async (): Promise<void> => {
  await query('TRUNCATE swipes, outbox');
  await redis.flushdb();
};

export interface TestActor {
  id: string;
  token: string;
}

// Свайп-сервис не знает про таблицу users — достаточно токена с валидной подписью.
export const makeActor = (app: FastifyInstance): TestActor => {
  const id = randomUUID();

  return { id, token: app.jwt.sign({ sub: id }, { expiresIn: '15m' }) };
};

export const swipe = async (
  app: FastifyInstance,
  actor: TestActor,
  targetUserId: string,
  decision: 'like' | 'pass' = 'like',
): Promise<{ matched: boolean; matchedAt: string | null }> => {
  const response = await app.inject({
    method: 'POST',
    url: '/swipes',
    headers: { authorization: `Bearer ${actor.token}` },
    payload: { targetUserId, decision },
  });

  return response.json<{ matched: boolean; matchedAt: string | null }>();
};
