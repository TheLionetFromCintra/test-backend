import fastifyJwt from '@fastify/jwt';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import { env } from './config/env.js';
import { closePool, query } from './db/pool.js';
import { closeRedis, redis } from './db/redis.js';
import { HttpError } from './lib/errors.js';
import { loggerOptions } from './lib/logger.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { deckRoutes } from './modules/deck/deck.routes.js';
import { notificationRoutes } from './modules/notification/notification.routes.js';
import { profileRoutes } from './modules/profile/profile.routes.js';
import { swipeRoutes } from './modules/swipe/swipe.routes.js';

export const buildApp = async (): Promise<FastifyInstance> => {
  const app = Fastify({ logger: loggerOptions('api') });

  await app.register(fastifyJwt, {
    secret: env.jwtSecret,
    sign: { expiresIn: env.jwtExpiresIn },
  });

  app.addHook('onClose', async () => {
    await Promise.all([closePool(), closeRedis()]);
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request payload',
          details: error.issues,
        },
      });
    }

    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message },
      });
    }

    request.log.error(error, 'unhandled error');

    return reply.status(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });

  app.get('/health', async () => {
    await Promise.all([query('SELECT 1'), redis.ping()]);

    return { status: 'ok', uptime: process.uptime() };
  });

  await app.register(authRoutes);
  await app.register(profileRoutes);
  await app.register(deckRoutes);
  await app.register(swipeRoutes);
  await app.register(notificationRoutes);

  return app;
};
