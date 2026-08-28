import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { orderPair, swipeBodySchema } from './swipe.schemas.js';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '99999999-9999-4999-8999-999999999999';

describe('orderPair', () => {
  it('меньший uuid всегда становится user_a', () => {
    assert.equal(orderPair(ALICE, BOB).userA, ALICE);
    assert.equal(orderPair(BOB, ALICE).userA, ALICE);
  });

  it('пара одинакова, кто бы ни свайпал первым', () => {
    const forward = orderPair(ALICE, BOB);
    const backward = orderPair(BOB, ALICE);

    assert.equal(forward.userA, backward.userA);
    assert.equal(forward.userB, backward.userB);
  });

  it('viewerIsA показывает, в какую колонку писать решение', () => {
    assert.equal(orderPair(ALICE, BOB).viewerIsA, true);
    assert.equal(orderPair(BOB, ALICE).viewerIsA, false);
  });
});

describe('swipeBodySchema', () => {
  it('принимает like и pass', () => {
    assert.equal(swipeBodySchema.safeParse({ targetUserId: BOB, decision: 'like' }).success, true);
    assert.equal(swipeBodySchema.safeParse({ targetUserId: BOB, decision: 'pass' }).success, true);
  });

  it('отклоняет прочие решения и кривой uuid', () => {
    assert.equal(
      swipeBodySchema.safeParse({ targetUserId: BOB, decision: 'maybe' }).success,
      false,
    );
    assert.equal(swipeBodySchema.safeParse({ targetUserId: 'x', decision: 'like' }).success, false);
  });
});
