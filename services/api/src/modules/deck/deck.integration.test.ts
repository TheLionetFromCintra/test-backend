import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { type FastifyInstance } from 'fastify';

import { query } from '../../db.js';
import {
  createTestApp,
  fillProfile,
  registerUser,
  resetDatabase,
  type TestUser,
} from '../../test-support/harness.js';

interface DeckResponse {
  cards: { userId: string; distanceKm: number | null }[];
  remaining: number;
  refilled: boolean;
}

const getDeck = async (app: FastifyInstance, user: TestUser, limit = 20): Promise<DeckResponse> => {
  const response = await app.inject({
    method: 'GET',
    url: `/deck?limit=${String(limit)}`,
    headers: { authorization: `Bearer ${user.accessToken}` },
  });

  return response.json<DeckResponse>();
};

describe('deck', () => {
  let app: FastifyInstance;
  let viewer: TestUser;

  before(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase();
    viewer = await registerUser(app, 'viewer@mail.ru');
    await fillProfile(app, viewer, { gender: 'male', interestedIn: 'female' });
  });

  after(() => app.close());

  it('требует заполненный профиль', async () => {
    const stranger = await registerUser(app, 'stranger@mail.ru');
    const response = await app.inject({
      method: 'GET',
      url: '/deck',
      headers: { authorization: `Bearer ${stranger.accessToken}` },
    });

    assert.equal(response.statusCode, 404);
  });

  it('отбирает по взаимным предпочтениям пола', async () => {
    const match = await registerUser(app, 'she@mail.ru');
    await fillProfile(app, match, { gender: 'female', interestedIn: 'male' });

    const wrongGender = await registerUser(app, 'he@mail.ru');
    await fillProfile(app, wrongGender, { gender: 'male', interestedIn: 'female' });

    const notInterested = await registerUser(app, 'her@mail.ru');
    await fillProfile(app, notInterested, { gender: 'female', interestedIn: 'female' });

    const deck = await getDeck(app, viewer);
    const ids = deck.cards.map((card) => card.userId);

    assert.ok(ids.includes(match.id));
    assert.ok(!ids.includes(wrongGender.id));
    assert.ok(!ids.includes(notInterested.id));
    assert.ok(!ids.includes(viewer.id));
  });

  it('не показывает тех, кто дальше радиуса поиска', async () => {
    const near = await registerUser(app, 'near@mail.ru');
    await fillProfile(app, near, {
      gender: 'female',
      interestedIn: 'male',
      latitude: 55.8,
      longitude: 37.7,
    });

    const far = await registerUser(app, 'far@mail.ru');
    await fillProfile(app, far, {
      gender: 'female',
      interestedIn: 'male',
      latitude: 59.93,
      longitude: 30.36,
    });

    const deck = await getDeck(app, viewer);
    const ids = deck.cards.map((card) => card.userId);

    assert.ok(ids.includes(near.id));
    assert.ok(!ids.includes(far.id));
  });

  it('считает расстояние по кругу, а не по прямоугольнику', async () => {
    const corner = await registerUser(app, 'corner@mail.ru');
    // Угол квадрата 50×50 км: в прямоугольник попадает, в круг радиусом 50 км — нет.
    await fillProfile(app, corner, {
      gender: 'female',
      interestedIn: 'male',
      latitude: 56.1,
      longitude: 38.2,
    });

    const deck = await getDeck(app, viewer);

    assert.ok(!deck.cards.some((card) => card.userId === corner.id));
  });

  it('исключает уже свайпнутых по локальной проекции', async () => {
    const target = await registerUser(app, 'swiped@mail.ru');
    await fillProfile(app, target, { gender: 'female', interestedIn: 'male' });

    await query(
      `INSERT INTO swiped_profiles (viewer_id, target_id, swiped_at) VALUES ($1, $2, now())`,
      [viewer.id, target.id],
    );

    const deck = await getDeck(app, viewer);

    assert.ok(!deck.cards.some((card) => card.userId === target.id));
  });

  it('не повторяет карточки между запросами', async () => {
    for (let i = 0; i < 6; i += 1) {
      const candidate = await registerUser(app, `c${String(i)}@mail.ru`);
      await fillProfile(app, candidate, { gender: 'female', interestedIn: 'male' });
    }

    const first = await getDeck(app, viewer, 3);
    const second = await getDeck(app, viewer, 3);
    const ids = [...first.cards, ...second.cards].map((card) => card.userId);

    assert.equal(new Set(ids).size, ids.length);
  });
});
