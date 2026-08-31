import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { type FastifyInstance } from 'fastify';

import { pool } from '../../db.js';
import { createTestApp, registerUser, resetDatabase } from '../../test-support/harness.js';

describe('auth', () => {
  let app: FastifyInstance;

  before(async () => {
    app = await createTestApp();
  });

  beforeEach(resetDatabase);

  // app.close() закрывает и пул, и Redis — за это отвечает onClose в buildApp.
  after(() => app.close());

  it('регистрирует пользователя и выдаёт пару токенов', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'new@mail.ru', password: 'superpass123' },
    });

    assert.equal(response.statusCode, 201);

    const body = response.json<{ accessToken: string; refreshToken: string }>();

    assert.ok(body.accessToken);
    assert.ok(body.refreshToken);
    assert.ok(!response.body.includes('argon2'));
  });

  it('не даёт занять один email дважды, игнорируя регистр', async () => {
    await registerUser(app, 'Vasya@mail.ru');

    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'vasya@mail.ru', password: 'superpass123' },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json<{ error: { code: string } }>().error.code, 'EMAIL_TAKEN');
  });

  it('одинаково отвечает на неверный пароль и несуществующего пользователя', async () => {
    await registerUser(app, 'someone@mail.ru');

    const wrongPassword = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'someone@mail.ru', password: 'wrongpassword' },
    });
    const noUser = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'ghost@mail.ru', password: 'superpass123' },
    });

    assert.equal(wrongPassword.statusCode, 401);
    assert.equal(noUser.statusCode, 401);
    assert.deepEqual(wrongPassword.json(), noUser.json());
  });

  it('ротирует refresh-токен и определяет повторное использование', async () => {
    const user = await registerUser(app, 'rotate@mail.ru');

    const first = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });

    assert.equal(first.statusCode, 200);

    const rotated = first.json<{ refreshToken: string }>();

    assert.notEqual(rotated.refreshToken, user.refreshToken);

    const reused = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });

    assert.equal(reused.statusCode, 401);
    assert.equal(reused.json<{ error: { code: string } }>().error.code, 'REFRESH_TOKEN_REUSED');

    const afterTheft = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: rotated.refreshToken },
    });

    assert.equal(afterTheft.statusCode, 401);
  });

  it('параллельная ротация одного токена не выдаёт две валидные пары', async () => {
    const user = await registerUser(app, 'race@mail.ru');

    // На холодном пуле второй запрос проигрывает гонку установке соединения
    // и читает токен уже заменённым — прогрев делает гонку настоящей.
    const warm = await Promise.all([1, 2, 3, 4].map(() => pool.connect()));

    for (const client of warm) {
      client.release();
    }

    const refresh = (): ReturnType<FastifyInstance['inject']> =>
      app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: user.refreshToken },
      });

    const [first, second] = await Promise.all([refresh(), refresh()]);
    const codes = [first.statusCode, second.statusCode];

    assert.ok(codes.includes(200));
    assert.ok(codes.includes(401));

    const rejected = first.statusCode === 401 ? first : second;

    assert.equal(rejected.json<{ error: { code: string } }>().error.code, 'REFRESH_TOKEN_REUSED');
  });

  it('logout гасит только свою сессию', async () => {
    const user = await registerUser(app, 'multi@mail.ru');
    const second = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'multi@mail.ru', password: 'superpass123' },
    });
    const other = second.json<{ refreshToken: string }>();

    await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: user.refreshToken },
    });

    const revoked = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    const alive = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: other.refreshToken },
    });

    assert.equal(revoked.json<{ error: { code: string } }>().error.code, 'REFRESH_TOKEN_REVOKED');
    assert.equal(alive.statusCode, 200);
  });

  it('не даёт обойти лимит логина подделанным токеном', async () => {
    // Payload без подписи: раньше каждый sub получал собственное ведро счётчика.
    const forged = (sub: string): string =>
      `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;

    const codes: number[] = [];

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { authorization: `Bearer ${forged(`attacker-${String(attempt)}`)}` },
        payload: { email: 'ghost@mail.ru', password: 'superpass123' },
      });

      codes.push(response.statusCode);
    }

    assert.ok(codes.includes(429));
  });

  it('не пускает в /auth/me без токена', async () => {
    const response = await app.inject({ method: 'GET', url: '/auth/me' });

    assert.equal(response.statusCode, 401);
  });
});
