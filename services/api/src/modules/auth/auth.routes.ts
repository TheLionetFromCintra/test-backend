import { notFound } from '@tinder/shared';
import { authenticate } from '@tinder/shared/auth-guard';
import type { FastifyInstance } from 'fastify';

import { env } from '../../config/env.js';
import { findUserById } from './auth.repository.js';
import { credentialsSchema, refreshTokenSchema } from './auth.schemas.js';
import { register, toPublicUser, verifyCredentials } from './auth.service.js';
import {
  issueRefreshToken,
  revokeAllSessions,
  revokeRefreshTokenByValue,
  rotateRefreshToken,
} from './refresh.service.js';

// Защита от перебора пароля.
const AUTH_RATE_LIMIT = { max: env.authRateLimitMax, timeWindow: env.authRateLimitWindow };

// Обновление токена вызывается штатно каждые 15 минут, поэтому лимит мягче.
const REFRESH_RATE_LIMIT = { max: env.refreshRateLimitMax, timeWindow: env.authRateLimitWindow };

export const authRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post('/auth/register', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (request, reply) => {
    const credentials = credentialsSchema.parse(request.body);
    const user = await register(credentials);
    const accessToken = app.jwt.sign({ sub: user.id });
    const refresh = await issueRefreshToken(user.id);

    return reply.status(201).send({
      user,
      accessToken,
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
    });
  });

  app.post('/auth/login', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (request) => {
    const credentials = credentialsSchema.parse(request.body);
    const user = await verifyCredentials(credentials);
    const accessToken = app.jwt.sign({ sub: user.id });
    const refresh = await issueRefreshToken(user.id);

    return {
      user,
      accessToken,
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
    };
  });

  app.post('/auth/refresh', { config: { rateLimit: REFRESH_RATE_LIMIT } }, async (request) => {
    const { refreshToken } = refreshTokenSchema.parse(request.body);
    const rotated = await rotateRefreshToken(refreshToken);

    return {
      accessToken: app.jwt.sign({ sub: rotated.userId }),
      refreshToken: rotated.token,
      refreshExpiresAt: rotated.expiresAt,
    };
  });

  app.post('/auth/logout', async (request, reply) => {
    const { refreshToken } = refreshTokenSchema.parse(request.body);

    await revokeRefreshTokenByValue(refreshToken);

    return reply.status(204).send();
  });

  app.post('/auth/logout-all', { preHandler: authenticate }, async (request) => {
    const revoked = await revokeAllSessions(request.user.sub);

    return { revoked };
  });

  app.get('/auth/me', { preHandler: authenticate }, async (request) => {
    const user = await findUserById(request.user.sub);

    if (!user) {
      throw notFound('USER_NOT_FOUND', 'User no longer exists');
    }

    return { user: toPublicUser(user) };
  });
};
