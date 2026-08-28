import { authenticate } from '@tinder/shared/auth-guard';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';

import { findNotifications } from './notification.repository.js';

const notificationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const notificationRoutes = async (app: FastifyInstance): Promise<void> => {
  app.get('/notifications', { preHandler: authenticate }, async (request) => {
    const { limit } = notificationsQuerySchema.parse(request.query);
    const rows = await findNotifications(request.user.sub, limit);

    return {
      notifications: rows.map((row) => ({
        id: row.id,
        type: row.type,
        payload: row.payload,
        createdAt: row.created_at,
      })),
    };
  });
};
