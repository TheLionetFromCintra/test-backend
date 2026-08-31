import { randomUUID } from 'node:crypto';

import { badRequest, conflict, notFound } from '@tinder/shared';
import sharp from 'sharp';

import { env } from '../../config/env.js';
import { withTransaction } from '../../db.js';
import { deleteObject, putObject, signedUrl } from '../../storage.js';
import {
  countPhotos,
  deletePhoto,
  findPhotoById,
  findPhotoByKey,
  findPhotos,
  insertPhoto,
  type PhotoRow,
} from './photo.repository.js';

const MAX_SIDE = 1080;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface Photo {
  id: string;
  position: number;
  width: number;
  height: number;
  url: string;
}

// Наружу отдаём короткую ссылку на свой редирект, а не подписанный URL хранилища.
export const photoUrl = (id: string): string => `${env.publicUrl}/photos/${id}`;

const toPhoto = (row: PhotoRow): Photo => ({
  id: row.id,
  position: row.position,
  width: row.width,
  height: row.height,
  url: photoUrl(row.id),
});

export const resolvePhotoLocation = async (id: string): Promise<string> => {
  const row = await findPhotoByKey(id);

  if (!row) {
    throw notFound('PHOTO_NOT_FOUND', 'Photo not found');
  }

  return signedUrl(row.storage_key);
};

export const uploadPhoto = async (userId: string, file: Buffer): Promise<Photo> => {
  if (file.length === 0) {
    throw badRequest('EMPTY_FILE', 'Uploaded file is empty');
  }

  // Ранний отказ, чтобы не жать зря картинку; настоящий лимит держит insertPhoto.
  if ((await countPhotos(userId)) >= env.maxPhotosPerUser) {
    throw conflict('PHOTO_LIMIT_REACHED', `At most ${String(env.maxPhotosPerUser)} photos allowed`);
  }

  const image = sharp(file, { failOn: 'error' });
  const meta = await image.metadata().catch(() => null);

  // Формат берём из содержимого: Content-Type и расширение подделываются тривиально.
  if (!meta?.format || !ALLOWED_FORMATS.has(meta.format)) {
    throw badRequest('UNSUPPORTED_IMAGE', 'Only JPEG, PNG and WebP images are supported');
  }

  const resized = await image
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  const key = `${userId}/${randomUUID()}.webp`;

  await putObject(key, resized.data, 'image/webp');

  const row = await insertPhoto(
    userId,
    key,
    env.maxPhotosPerUser,
    resized.info.width,
    resized.info.height,
    resized.info.size,
  );

  if (!row) {
    // Параллельная загрузка успела занять последнюю позицию — объект уже не нужен.
    await deleteObject(key).catch(() => undefined);

    throw conflict('PHOTO_LIMIT_REACHED', `At most ${String(env.maxPhotosPerUser)} photos allowed`);
  }

  return toPhoto(row);
};

export const listPhotos = async (userId: string): Promise<Photo[]> =>
  (await findPhotos(userId)).map(toPhoto);

export const removePhoto = async (userId: string, id: string): Promise<void> => {
  const row = await findPhotoById(userId, id);

  if (!row) {
    throw notFound('PHOTO_NOT_FOUND', 'Photo not found');
  }

  // Объект удаляем внутри транзакции: если хранилище недоступно, строка останется
  // на месте и удаление можно повторить, а не пропадёт вместе с недоступным файлом.
  await withTransaction(async (client) => {
    await deletePhoto(client, userId, id);
    await deleteObject(row.storage_key);
  });
};
