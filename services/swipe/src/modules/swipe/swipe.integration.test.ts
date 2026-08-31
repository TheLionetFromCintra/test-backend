import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { type FastifyInstance } from 'fastify';

import { query } from '../../db.js';
import { createTestApp, makeActor, resetDatabase, swipe } from '../../test-support/harness.js';

describe('swipes', () => {
  let app: FastifyInstance;

  before(async () => {
    app = await createTestApp();
  });

  beforeEach(resetDatabase);

  after(() => app.close());

  it('односторонний лайк не создаёт совпадения', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    const result = await swipe(app, alice, bob.id);

    assert.equal(result.matched, false);
  });

  it('встречный лайк даёт совпадение независимо от порядка id', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);
    const result = await swipe(app, bob, alice.id);

    assert.equal(result.matched, true);
    assert.ok(result.matchedAt);
  });

  it('хранит пару в одной строке', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);
    await swipe(app, bob, alice.id);

    const rows = await query<{ count: string }>('SELECT count(*) FROM swipes');

    assert.equal(rows.rows[0]?.count, '1');
  });

  it('pass в ответ на лайк совпадения не даёт', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);
    const result = await swipe(app, bob, alice.id, 'pass');

    assert.equal(result.matched, false);
  });

  it('повторный свайп не сбрасывает время совпадения', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);
    const first = await swipe(app, bob, alice.id);
    const repeated = await swipe(app, alice, bob.id);

    assert.equal(repeated.matchedAt, first.matchedAt);
  });

  it('складывает события в outbox одной транзакцией со свайпом', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);
    await swipe(app, bob, alice.id);

    const events = await query<{ topic: string }>('SELECT topic FROM outbox ORDER BY id');
    const topics = events.rows.map((row) => row.topic);

    assert.equal(topics.filter((topic) => topic === 'swipe-recorded').length, 2);
    assert.equal(topics.filter((topic) => topic === 'match-created').length, 1);
  });

  it('в событие идёт время базы, а не приложения', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);

    const row = (
      await query<{ swiped_at: string; updated_at: Date }>(
        `SELECT o.payload->>'swipedAt' AS swiped_at, s.updated_at
         FROM outbox o, swipes s
         WHERE o.topic = 'swipe-recorded'`,
      )
    ).rows[0];

    assert.ok(row);
    assert.equal(row.swiped_at, row.updated_at.toISOString());
  });

  it('запрещает свайпать самого себя', async () => {
    const alice = makeActor(app);

    const response = await app.inject({
      method: 'POST',
      url: '/swipes',
      headers: { authorization: `Bearer ${alice.token}` },
      payload: { targetUserId: alice.id, decision: 'like' },
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json<{ error: { code: string } }>().error.code, 'SELF_SWIPE');
  });

  it('возвращает совпадения списком идентификаторов', async () => {
    const alice = makeActor(app);
    const bob = makeActor(app);

    await swipe(app, alice, bob.id);
    await swipe(app, bob, alice.id);

    const response = await app.inject({
      method: 'GET',
      url: '/matches',
      headers: { authorization: `Bearer ${alice.token}` },
    });

    const { matches } = response.json<{ matches: { userId: string }[] }>();

    assert.equal(matches.length, 1);
    assert.equal(matches[0]?.userId, bob.id);
  });
});
