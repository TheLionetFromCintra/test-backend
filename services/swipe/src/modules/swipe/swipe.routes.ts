import { authenticate } from '@tinder/shared/auth-guard';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { swipeBodySchema } from './swipe.schemas.js';
import { getMatches, swipe } from './swipe.service.js';

const matchesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const swipeRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post(
    '/swipes',
    {
      preHandler: authenticate,
      config: { rateLimit: { max: env.swipeRateLimitMax, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const input = swipeBodySchema.parse(request.body);
      const result = await swipe(request.user.sub, input);

      return reply.status(201).send(result);
    },
  );

  app.get('/matches', { preHandler: authenticate }, async (request) => {
    const { limit } = matchesQuerySchema.parse(request.query);

    return { matches: await getMatches(request.user.sub, limit) };
  });
};
