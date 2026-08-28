import { authenticate } from '@tinder/shared/auth-guard';
import { type FastifyInstance } from 'fastify';

import { upsertProfileSchema, userIdParamSchema } from './profile.schemas.js';
import { getOwnProfile, getPublicProfile, saveOwnProfile } from './profile.service.js';

export const profileRoutes = async (app: FastifyInstance): Promise<void> => {
  app.put('/profile/me', { preHandler: authenticate }, async (request) => {
    const input = upsertProfileSchema.parse(request.body);
    const profile = await saveOwnProfile(request.user.sub, input);

    return { profile };
  });

  app.get('/profile/me', { preHandler: authenticate }, async (request) => {
    const profile = await getOwnProfile(request.user.sub);

    return { profile };
  });

  app.get('/profiles/:userId', { preHandler: authenticate }, async (request) => {
    const { userId } = userIdParamSchema.parse(request.params);
    const profile = await getPublicProfile(userId);

    return { profile };
  });
};
