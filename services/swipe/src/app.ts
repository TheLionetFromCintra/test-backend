import fastifyJwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { HttpError, loggerOptions, rateLimitError, rateLimitKey } from '@tinder/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import { env } from './config/env.js';
import { closeDb, query } from './db.js';
import { swipeRoutes } from './modules/swipe/swipe.routes.js';
import { closeRedis, redis } from './redis.js';

export const buildApp = async (): Promise<FastifyInstance> => {
  const app = Fastify({ logger: loggerOptions('swipe') });

  await app.register(rateLimit, {
    global: true,
    max: env.rateLimitMax,
    timeWindow: '1 minute',
    redis,
    nameSpace: 'rl:swipe:',
    keyGenerator: rateLimitKey,
    errorResponseBuilder: rateLimitError,
  });

  await app.register(fastifyJwt, { secret: env.jwtSecret });

  app.addHook('onClose', async () => {
    await Promise.all([closeDb(), closeRedis()]);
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
    const postgresUp = await query('SELECT 1').then(
      () => true,
      () => false,
    );

    if (!postgresUp) {
      request.log.error({ postgres: false }, 'health check failed');

      return reply.status(503).send({ status: 'unavailable', postgres: false });
    }

    return { status: 'ok', service: 'swipe', uptime: process.uptime() };
  });

  await app.register(swipeRoutes);

  return app;
};
