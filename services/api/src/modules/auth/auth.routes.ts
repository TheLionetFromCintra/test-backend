import { notFound } from '@tinder/shared';
import { authenticate } from '@tinder/shared/auth-guard';
import type { FastifyInstance } from 'fastify';

import { env } from '../../config/env.js';
import { findUserById } from './auth.repository.js';
import { credentialsSchema } from './auth.schemas.js';
import { register, toPublicUser, verifyCredentials } from './auth.service.js';

// Перебор пароля должен упираться в лимит задолго до того, как станет осмысленным.
const AUTH_RATE_LIMIT = { max: env.authRateLimitMax, timeWindow: env.authRateLimitWindow };

export const authRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post('/auth/register', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (request, reply) => {
    const credentials = credentialsSchema.parse(request.body);
    const user = await register(credentials);
    const accessToken = app.jwt.sign({ sub: user.id });

    return reply.status(201).send({ user, accessToken });
  });

  app.post('/auth/login', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (request) => {
    const credentials = credentialsSchema.parse(request.body);
    const user = await verifyCredentials(credentials);
    const accessToken = app.jwt.sign({ sub: user.id });

    return { user, accessToken };
  });

  app.get('/auth/me', { preHandler: authenticate }, async (request) => {
    const user = await findUserById(request.user.sub);

    if (!user) {
      throw notFound('USER_NOT_FOUND', 'User no longer exists');
    }

    return { user: toPublicUser(user) };
  });
};
