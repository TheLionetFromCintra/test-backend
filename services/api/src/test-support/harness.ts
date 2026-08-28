import { type FastifyInstance } from 'fastify';

import { buildApp } from '../app.js';
import { query } from '../db.js';
import { redis } from '../redis.js';

export const createTestApp = async (): Promise<FastifyInstance> =>
  buildApp({ startConsumers: false });

// Между тестами чистим данные, а не пересоздаём схему: TRUNCATE на порядок быстрее миграций.
export const resetDatabase = async (): Promise<void> => {
  await query(
    'TRUNCATE users, profiles, notifications, swiped_profiles, refresh_tokens, profile_photos CASCADE',
  );
  await redis.flushdb();
};

export interface TestUser {
  id: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

export const registerUser = async (app: FastifyInstance, email: string): Promise<TestUser> => {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { email, password: 'superpass123' },
  });

  const body = response.json<{
    user: { id: string };
    accessToken: string;
    refreshToken: string;
  }>();

  return {
    id: body.user.id,
    email,
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
  };
};

export const fillProfile = async (
  app: FastifyInstance,
  user: TestUser,
  overrides: Record<string, unknown> = {},
): Promise<void> => {
  await app.inject({
    method: 'PUT',
    url: '/profile/me',
    headers: { authorization: `Bearer ${user.accessToken}` },
    payload: {
      displayName: 'Test',
      birthDate: '1995-06-15',
      gender: 'female',
      interestedIn: 'everyone',
      latitude: 55.75,
      longitude: 37.61,
      searchRadiusKm: 50,
      ...overrides,
    },
  });
};
