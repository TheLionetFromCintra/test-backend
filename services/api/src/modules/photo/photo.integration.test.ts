import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { type FastifyInstance } from 'fastify';
import sharp from 'sharp';

import {
  createTestApp,
  fillProfile,
  registerUser,
  resetDatabase,
  type TestUser,
} from '../../test-support/harness.js';
import { insertPhoto, type PhotoRow } from './photo.repository.js';

const makeImage = async (width: number, height: number): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: '#4488cc' } })
    .jpeg()
    .toBuffer();

const upload = async (
  app: FastifyInstance,
  user: TestUser,
  file: Buffer,
  filename = 'photo.jpg',
): Promise<ReturnType<FastifyInstance['inject']>> => {
  const form = new FormData();

  form.append('file', new Blob([new Uint8Array(file)], { type: 'image/jpeg' }), filename);

  const request = new Request('http://localhost/profile/photos', { method: 'POST', body: form });
  const body = Buffer.from(await request.arrayBuffer());

  return app.inject({
    method: 'POST',
    url: '/profile/photos',
    headers: {
      authorization: `Bearer ${user.accessToken}`,
      'content-type': request.headers.get('content-type') ?? '',
    },
    payload: body,
  });
};

describe('photos', () => {
  let app: FastifyInstance;
  let user: TestUser;

  before(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser(app, 'photo@mail.ru');
    await fillProfile(app, user);
  });

  after(() => app.close());

  it('уменьшает большое фото и переводит в webp', async () => {
    const response = await upload(app, user, await makeImage(3000, 2000));

    assert.equal(response.statusCode, 201);

    const { photo } = response.json<{
      photo: { id: string; width: number; height: number; url: string };
    }>();

    assert.equal(photo.width, 1080);
    assert.equal(photo.height, 720);
    assert.ok(photo.url.endsWith(`/photos/${photo.id}`));
  });

  it('определяет формат по содержимому, а не по заголовку', async () => {
    const response = await upload(app, user, Buffer.from('это текст, а не картинка'));

    assert.equal(response.statusCode, 400);
    assert.equal(response.json<{ error: { code: string } }>().error.code, 'UNSUPPORTED_IMAGE');
  });

  it('не даёт загрузить больше лимита', async () => {
    const image = await makeImage(200, 200);

    for (let i = 0; i < 6; i += 1) {
      const ok = await upload(app, user, image);

      assert.equal(ok.statusCode, 201);
    }

    const extra = await upload(app, user, image);

    assert.equal(extra.statusCode, 409);
    assert.equal(extra.json<{ error: { code: string } }>().error.code, 'PHOTO_LIMIT_REACHED');
  });

  it('параллельные загрузки не дерутся за позицию и держат лимит', async () => {
    const image = await makeImage(200, 200);
    const responses = await Promise.all(Array.from({ length: 8 }, () => upload(app, user, image)));
    const codes = responses.map((response) => response.statusCode);

    assert.equal(codes.filter((code) => code === 201).length, 6);
    assert.equal(codes.filter((code) => code === 409).length, 2);
  });

  it('потолок позиций задаётся конфигом, а не схемой', async () => {
    const rows: (PhotoRow | null)[] = [];

    // Схема раньше жёстко ограничивала позицию диапазоном 0..5.
    for (let i = 0; i < 7; i += 1) {
      rows.push(await insertPhoto(user.id, `${user.id}/${String(i)}.webp`, 8, 10, 10, 100));
    }

    assert.equal(rows.at(-1)?.position, 6);
    assert.equal(await insertPhoto(user.id, `${user.id}/x.webp`, 2, 10, 10, 100), null);
  });

  it('удаляет фото и освобождает позицию', async () => {
    const first = await upload(app, user, await makeImage(200, 200));
    const { photo } = first.json<{ photo: { id: string; position: number } }>();

    assert.equal(photo.position, 0);

    const removed = await app.inject({
      method: 'DELETE',
      url: `/profile/photos/${photo.id}`,
      headers: { authorization: `Bearer ${user.accessToken}` },
    });

    assert.equal(removed.statusCode, 204);

    const next = await upload(app, user, await makeImage(200, 200));

    assert.equal(next.json<{ photo: { position: number } }>().photo.position, 0);
  });

  it('короткая ссылка редиректит на подписанный адрес хранилища', async () => {
    const uploaded = await upload(app, user, await makeImage(300, 300));
    const { photo } = uploaded.json<{ photo: { id: string } }>();

    const response = await app.inject({ method: 'GET', url: `/photos/${photo.id}` });

    assert.equal(response.statusCode, 302);

    const location = response.headers.location;

    assert.ok(typeof location === 'string');
    assert.ok(location.includes('X-Amz-Signature'));
    assert.ok(location.includes('.webp'));
  });

  it('ссылка на несуществующее фото даёт 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/photos/00000000-0000-4000-8000-000000000000',
    });

    assert.equal(response.statusCode, 404);
  });

  it('не даёт удалить чужое фото', async () => {
    const uploaded = await upload(app, user, await makeImage(200, 200));
    const { photo } = uploaded.json<{ photo: { id: string } }>();

    const stranger = await registerUser(app, 'stranger@mail.ru');
    const response = await app.inject({
      method: 'DELETE',
      url: `/profile/photos/${photo.id}`,
      headers: { authorization: `Bearer ${stranger.accessToken}` },
    });

    assert.equal(response.statusCode, 404);
  });

  it('первое фото попадает в карточку колоды', async () => {
    const candidate = await registerUser(app, 'candidate@mail.ru');

    await fillProfile(app, candidate, { gender: 'female', interestedIn: 'male' });
    await upload(app, candidate, await makeImage(400, 400));

    const viewer = await registerUser(app, 'viewer@mail.ru');

    await fillProfile(app, viewer, { gender: 'male', interestedIn: 'female' });

    const deck = await app.inject({
      method: 'GET',
      url: '/deck?limit=20',
      headers: { authorization: `Bearer ${viewer.accessToken}` },
    });

    const card = deck
      .json<{ cards: { userId: string; photoUrl: string | null }[] }>()
      .cards.find((item) => item.userId === candidate.id);

    assert.ok(card);
    assert.ok(card.photoUrl?.includes('/photos/'));
  });
});
