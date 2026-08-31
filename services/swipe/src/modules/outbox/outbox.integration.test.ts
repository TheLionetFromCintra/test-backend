import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';

import { closeDb, query, withTransaction } from '../../db.js';
import { claimBatch, enqueueEvent, markPublished, releaseFailed } from './outbox.repository.js';

const enqueue = async (key: string): Promise<void> => {
  await withTransaction((client) => enqueueEvent(client, 'swipe-recorded', key, { key }));
};

describe('outbox', () => {
  beforeEach(async () => {
    await query('TRUNCATE outbox');
  });

  after(() => closeDb());

  it('взятая строка не достаётся второму публикатору', async () => {
    await enqueue('a');

    assert.equal((await claimBatch(10, 60, 5)).length, 1);
    assert.equal((await claimBatch(10, 60, 5)).length, 0);
  });

  it('протухший захват возвращает строку в работу', async () => {
    await enqueue('a');
    await claimBatch(10, 60, 5);

    assert.equal((await claimBatch(10, 0, 5)).length, 1);
  });

  it('неудача снимает захват и увеличивает счётчик попыток', async () => {
    await enqueue('a');

    const [row] = await claimBatch(10, 60, 5);

    assert.ok(row);

    await releaseFailed([row.id], 'кривой топик', true);

    const stored = (
      await query<{ attempts: number; last_error: string; claimed_at: Date | null }>(
        'SELECT attempts, last_error, claimed_at FROM outbox WHERE id = $1',
        [row.id],
      )
    ).rows[0];

    assert.ok(stored);
    assert.equal(stored.attempts, 1);
    assert.equal(stored.last_error, 'кривой топик');
    assert.equal(stored.claimed_at, null);
    assert.equal((await claimBatch(10, 60, 5)).length, 1);
  });

  it('отказ без известного виноватого не трогает ни попытки, ни ошибку', async () => {
    await enqueue('a');

    const [row] = await claimBatch(10, 60, 5);

    assert.ok(row);

    await releaseFailed([row.id], 'kafka недоступна', false);

    const stored = (
      await query<{ attempts: number; last_error: string | null }>(
        'SELECT attempts, last_error FROM outbox WHERE id = $1',
        [row.id],
      )
    ).rows[0];

    assert.ok(stored);
    assert.equal(stored.attempts, 0);
    assert.equal(stored.last_error, null);
  });

  it('исчерпавшая попытки строка паркуется и не держит очередь', async () => {
    await enqueue('плохая');
    await enqueue('хорошая');

    const [bad] = await claimBatch(10, 60, 1);

    assert.ok(bad);

    await releaseFailed([bad.id], 'кривой топик', true);

    const next = await claimBatch(10, 0, 1);

    assert.deepEqual(
      next.map((row) => row.message_key),
      ['хорошая'],
    );
  });

  it('опубликованную строку никто не берёт заново', async () => {
    await enqueue('a');

    const [row] = await claimBatch(10, 60, 5);

    assert.ok(row);

    await markPublished([row.id]);

    assert.equal((await claimBatch(10, 0, 5)).length, 0);
  });
});
