import { badRequest } from '@tinder/shared';
import { authenticate } from '@tinder/shared/auth-guard';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { listPhotos, removePhoto, uploadPhoto } from './photo.service.js';

const photoIdParamSchema = z.object({ id: z.uuid() });

export const photoRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post('/profile/photos', { preHandler: authenticate }, async (request, reply) => {
    // request.file() бросает и когда файла нет, и когда тело вообще не multipart.
    const file = await request.file().catch(() => null);

    if (!file) {
      throw badRequest('FILE_REQUIRED', 'Multipart file is required');
    }

    const photo = await uploadPhoto(request.user.sub, await file.toBuffer());

    return reply.status(201).send({ photo });
  });

  app.get('/profile/photos', { preHandler: authenticate }, async (request) => ({
    photos: await listPhotos(request.user.sub),
  }));

  app.delete('/profile/photos/:id', { preHandler: authenticate }, async (request, reply) => {
    const { id } = photoIdParamSchema.parse(request.params);

    await removePhoto(request.user.sub, id);

    return reply.status(204).send();
  });
};
