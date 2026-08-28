import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { deckQuerySchema } from './deck.schemas.js';

describe('deckQuerySchema', () => {
  it('без параметра берёт значение по умолчанию', () => {
    assert.equal(deckQuerySchema.parse({}).limit, 20);
  });

  it('приводит строку из query к числу', () => {
    assert.equal(deckQuerySchema.parse({ limit: '10' }).limit, 10);
  });

  it('не даёт заказать колоду больше потолка', () => {
    assert.equal(deckQuerySchema.safeParse({ limit: '500' }).success, false);
    assert.equal(deckQuerySchema.safeParse({ limit: '50' }).success, true);
  });

  it('отклоняет ноль, отрицательные и дробные значения', () => {
    assert.equal(deckQuerySchema.safeParse({ limit: '0' }).success, false);
    assert.equal(deckQuerySchema.safeParse({ limit: '-5' }).success, false);
    assert.equal(deckQuerySchema.safeParse({ limit: '2.7' }).success, false);
  });
});
