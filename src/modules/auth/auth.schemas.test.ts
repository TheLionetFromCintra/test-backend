import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { credentialsSchema } from './auth.schemas.js';

describe('credentialsSchema', () => {
  it('принимает валидные данные', () => {
    const parsed = credentialsSchema.parse({ email: 'vasya@mail.ru', password: 'superpass123' });

    assert.equal(parsed.email, 'vasya@mail.ru');
  });

  it('отклоняет пароль короче 8 символов', () => {
    assert.equal(
      credentialsSchema.safeParse({ email: 'vasya@mail.ru', password: 'short' }).success,
      false,
    );
  });

  it('отклоняет невалидный email', () => {
    assert.equal(
      credentialsSchema.safeParse({ email: 'not-an-email', password: 'superpass123' }).success,
      false,
    );
  });

  it('обрезает пробелы вокруг email', () => {
    const parsed = credentialsSchema.parse({
      email: '  vasya@mail.ru  ',
      password: 'superpass123',
    });

    assert.equal(parsed.email, 'vasya@mail.ru');
  });
});
