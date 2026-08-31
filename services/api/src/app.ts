import fastifyJwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { HttpError, loggerOptions, rateLimitError, rateLimitKey } from '@tinder/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import { env } from './config/env.js';
import { closeDb, query } from './db.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { deckRoutes } from './modules/deck/deck.routes.js';
import { notificationRoutes } from './modules/notification/notification.routes.js';
import { photoRoutes } from './modules/photo/photo.routes.js';
import { profileRoutes } from './modules/profile/profile.routes.js';
import { closeRedis, redis } from './redis.js';
import { startSwipeProjection, stopSwipeProjection } from './swipe-projection.js';
import { startTokenCleanup } from './token-cleanup.js';

export interface BuildAppOptions {
  startConsumers?: boolean;
}

export const buildApp = async ({
  startConsumers = true,
}: BuildAppOptions = {}): Promise<FastifyInstance> => {
  const app = Fastify({ logger: loggerOptions('api') });

  // Счётчики в Redis: в памяти каждый инстанс считал бы свой лимит.
  await app.register(rateLimit, {
    global: true,
    max: env.rateLimitMax,
    timeWindow: '1 minute',
    redis,
    nameSpace: 'rl:api:',
    keyGenerator: rateLimitKey,
    errorResponseBuilder: rateLimitError,
  });

  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

  await app.register(fastifyJwt, {
    secret: env.jwtSecret,
    sign: { expiresIn: env.jwtExpiresIn },
  });

  app.addHook('onClose', async () => {
    if (cleanupTimer) {
      clearInterval(cleanupTimer);
    }

    await Promise.all([closeDb(), closeRedis(), startConsumers ? stopSwipeProjection() : null]);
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

  // Без лимита: иначе поток запросов с того же адреса гасит и проверку живости.
  app.get('/health', { config: { rateLimit: false } }, async (request, reply) => {
    const [postgresUp, redisUp] = await Promise.all([
      query('SELECT 1').then(
        () => true,
        () => false,
      ),
      redis.ping().then(
        () => true,
        () => false,
      ),
    ]);

    if (!postgresUp || !redisUp) {
      request.log.error({ postgres: postgresUp, redis: redisUp }, 'health check failed');

      return reply
        .status(503)
        .send({ status: 'unavailable', postgres: postgresUp, redis: redisUp });
    }

    return { status: 'ok', uptime: process.uptime() };
  });

  if (startConsumers) {
    await startSwipeProjection(app.log as never);
  }

  const cleanupTimer = startConsumers ? startTokenCleanup(app.log as never) : null;

  await app.register(authRoutes);
  await app.register(profileRoutes);
  await app.register(photoRoutes);
  await app.register(deckRoutes);
  await app.register(notificationRoutes);

  return app;
};
