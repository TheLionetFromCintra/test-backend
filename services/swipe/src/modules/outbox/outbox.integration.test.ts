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

    assert.equal((await claimBatch(10, 60)).length, 1);
    assert.equal((await claimBatch(10, 60)).length, 0);
  });

  it('протухший захват возвращает строку в работу', async () => {
    await enqueue('a');
    await claimBatch(10, 60);

    assert.equal((await claimBatch(10, 0)).length, 1);
  });

  it('неудача снимает захват и увеличивает счётчик попыток', async () => {
    await enqueue('a');

    const [row] = await claimBatch(10, 60);

    assert.ok(row);

    await releaseFailed([row.id], 'kafka недоступна');

    const stored = (
      await query<{ attempts: number; last_error: string; claimed_at: Date | null }>(
        'SELECT attempts, last_error, claimed_at FROM outbox WHERE id = $1',
        [row.id],
      )
    ).rows[0];

    assert.ok(stored);
    assert.equal(stored.attempts, 1);
    assert.equal(stored.last_error, 'kafka недоступна');
    assert.equal(stored.claimed_at, null);
    assert.equal((await claimBatch(10, 60)).length, 1);
  });

  it('опубликованную строку никто не берёт заново', async () => {
    await enqueue('a');

    const [row] = await claimBatch(10, 60);

    assert.ok(row);

    await markPublished([row.id]);

    assert.equal((await claimBatch(10, 0)).length, 0);
  });
});
