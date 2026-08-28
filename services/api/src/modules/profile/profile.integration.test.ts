import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { type FastifyInstance } from 'fastify';

import {
  createTestApp,
  fillProfile,
  registerUser,
  resetDatabase,
  type TestUser,
} from '../../test-support/harness.js';

describe('profile', () => {
  let app: FastifyInstance;
  let user: TestUser;

  before(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser(app, 'owner@mail.ru');
  });

  after(() => app.close());

  it('до заполнения профиля возвращает 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/profile/me',
      headers: { authorization: `Bearer ${user.accessToken}` },
    });

    assert.equal(response.statusCode, 404);
  });

  it('PUT идемпотентен: повторный вызов обновляет ту же строку', async () => {
    await fillProfile(app, user, { displayName: 'Первый' });
    await fillProfile(app, user, { displayName: 'Второй' });

    const response = await app.inject({
      method: 'GET',
      url: '/profile/me',
      headers: { authorization: `Bearer ${user.accessToken}` },
    });

    assert.equal(
      response.json<{ profile: { displayName: string } }>().profile.displayName,
      'Второй',
    );
  });

  it('не отдаёт наружу дату рождения, координаты и предпочтения', async () => {
    await fillProfile(app, user);

    const viewer = await registerUser(app, 'viewer@mail.ru');
    const response = await app.inject({
      method: 'GET',
      url: `/profiles/${user.id}`,
      headers: { authorization: `Bearer ${viewer.accessToken}` },
    });

    const { profile } = response.json<{
      profile: {
        age?: number;
        birthDate?: string;
        latitude?: number;
        interestedIn?: string;
      };
    }>();

    assert.ok(typeof profile.age === 'number');
    assert.equal(profile.birthDate, undefined);
    assert.equal(profile.latitude, undefined);
    assert.equal(profile.interestedIn, undefined);
  });

  it('отклоняет возраст меньше 18 лет', async () => {
    const tooYoung = new Date();

    tooYoung.setUTCFullYear(tooYoung.getUTCFullYear() - 16);

    const response = await app.inject({
      method: 'PUT',
      url: '/profile/me',
      headers: { authorization: `Bearer ${user.accessToken}` },
      payload: {
        displayName: 'Малой',
        birthDate: tooYoung.toISOString().slice(0, 10),
        gender: 'male',
        interestedIn: 'female',
      },
    });

    assert.equal(response.statusCode, 400);
  });

  it('требует обе координаты сразу', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/profile/me',
      headers: { authorization: `Bearer ${user.accessToken}` },
      payload: {
        displayName: 'Вася',
        birthDate: '1995-06-15',
        gender: 'male',
        interestedIn: 'female',
        latitude: 55.75,
      },
    });

    assert.equal(response.statusCode, 400);
  });
});
