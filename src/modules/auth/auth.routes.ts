import type { FastifyInstance } from 'fastify';

import { authenticate } from '../../lib/auth-guard.js';
import { notFound } from '../../lib/errors.js';
import { findUserById } from './auth.repository.js';
import { credentialsSchema } from './auth.schemas.js';
import { register, toPublicUser, verifyCredentials } from './auth.service.js';

export const authRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post('/auth/register', async (request, reply) => {
    const credentials = credentialsSchema.parse(request.body);
    const user = await register(credentials);
    const accessToken = app.jwt.sign({ sub: user.id });

    return reply.status(201).send({ user, accessToken });
  });

  app.post('/auth/login', async (request) => {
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
