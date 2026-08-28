import { authenticate } from '@tinder/shared/auth-guard';
import { type FastifyInstance } from 'fastify';

import { deckQuerySchema } from './deck.schemas.js';
import { getDeck } from './deck.service.js';

export const deckRoutes = async (app: FastifyInstance): Promise<void> => {
  app.get('/deck', { preHandler: authenticate }, async (request) => {
    const { limit } = deckQuerySchema.parse(request.query);

    return getDeck(request.user.sub, limit);
  });
};
