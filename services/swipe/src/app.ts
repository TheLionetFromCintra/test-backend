import fastifyJwt from '@fastify/jwt';
import { HttpError, loggerOptions } from '@tinder/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

import { env } from './config/env.js';
import { closeDb, query } from './db.js';
import { swipeRoutes } from './modules/swipe/swipe.routes.js';

export const buildApp = async (): Promise<FastifyInstance> => {
  const app = Fastify({ logger: loggerOptions('swipe') });

  // Тот же JWT_SECRET, что и у API: токен выписывает auth, а проверить его
  // может любой сервис — для этого не нужен ни запрос к API, ни общая база.
  await app.register(fastifyJwt, { secret: env.jwtSecret });

  app.addHook('onClose', async () => {
    await closeDb();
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
    await query('SELECT 1');

    return { status: 'ok', service: 'swipe', uptime: process.uptime() };
  });

  await app.register(swipeRoutes);

  return app;
};
