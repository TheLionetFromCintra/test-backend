import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { matchCreatedEventSchema, parseEvent } from './events.js';

const VALID = JSON.stringify({
  matchId: 'a:b',
  users: ['11111111-1111-4111-8111-111111111111', '99999999-9999-4999-8999-999999999999'],
  matchedAt: '2026-08-31T10:00:00.000Z',
});

describe('parseEvent', () => {
  it('разбирает корректное событие', () => {
    const parsed = parseEvent(matchCreatedEventSchema, VALID);

    assert.equal(parsed.ok, true);
    assert.equal(parsed.data.matchId, 'a:b');
  });

  it('не бросает на не-JSON, а возвращает причину для DLQ', () => {
    const parsed = parseEvent(matchCreatedEventSchema, 'не json вовсе');

    assert.equal(parsed.ok, false);
    assert.ok(parsed.reason.startsWith('invalid json:'));
  });

  it('не бросает на пустой строке', () => {
    assert.equal(parseEvent(matchCreatedEventSchema, '').ok, false);
  });

  it('отбивает валидный JSON, не подходящий под схему', () => {
    const parsed = parseEvent(matchCreatedEventSchema, '{"matchId":"a:b"}');

    assert.equal(parsed.ok, false);
    assert.ok(parsed.reason.startsWith('malformed event:'));
    assert.ok(parsed.issues.length > 0);
  });
});
