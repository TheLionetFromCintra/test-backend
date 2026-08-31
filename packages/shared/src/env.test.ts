import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { numeric } from './env.js';

const NAME = 'TEST_NUMERIC_VALUE';

const set = (value: string | undefined): void => {
  if (value === undefined) {
    delete process.env.TEST_NUMERIC_VALUE;

    return;
  }

  process.env.TEST_NUMERIC_VALUE = value;
};

describe('numeric', () => {
  afterEach(() => {
    set(undefined);
  });

  it('без переменной берёт значение по умолчанию', () => {
    assert.equal(numeric(NAME, 42), 42);
  });

  it('пустая строка тоже даёт значение по умолчанию', () => {
    set('   ');

    assert.equal(numeric(NAME, 42), 42);
  });

  it('разбирает целое число', () => {
    set('7');

    assert.equal(numeric(NAME, 42), 7);
  });

  it('не пропускает мусор вместо числа', () => {
    set('триста');

    assert.throws(() => numeric(NAME, 42), /must be a non-negative integer/);
  });

  it('не пропускает дробное и отрицательное', () => {
    set('2.5');
    assert.throws(() => numeric(NAME, 42));

    set('-1');
    assert.throws(() => numeric(NAME, 42));
  });
});
