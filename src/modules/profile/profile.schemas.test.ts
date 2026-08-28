import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { calculateAge, upsertProfileSchema, userIdParamSchema } from './profile.schemas.js';

const at = (iso: string): Date => new Date(`${iso}T12:00:00Z`);

describe('calculateAge', () => {
  it('считает полные годы', () => {
    assert.equal(calculateAge('1990-01-01', at('2026-01-01')), 36);
  });

  it('за день до дня рождения возраст ещё прежний', () => {
    assert.equal(calculateAge('1990-06-15', at('2026-06-14')), 35);
  });

  it('в день рождения возраст увеличивается', () => {
    assert.equal(calculateAge('1990-06-15', at('2026-06-15')), 36);
  });

  it('корректен для рождённых 29 февраля', () => {
    assert.equal(calculateAge('2000-02-29', at('2026-02-28')), 25);
    assert.equal(calculateAge('2000-02-29', at('2026-03-01')), 26);
  });
});

const validProfile = {
  displayName: 'Вася',
  birthDate: '1995-06-15',
  gender: 'male',
  interestedIn: 'female',
};

describe('upsertProfileSchema', () => {
  it('подставляет значения по умолчанию', () => {
    const parsed = upsertProfileSchema.parse(validProfile);

    assert.equal(parsed.minAge, 18);
    assert.equal(parsed.maxAge, 100);
    assert.equal(parsed.searchRadiusKm, 50);
  });

  it('обрезает пробелы в имени', () => {
    const parsed = upsertProfileSchema.parse({ ...validProfile, displayName: '  Вася  ' });

    assert.equal(parsed.displayName, 'Вася');
  });

  it('отклоняет несовершеннолетних', () => {
    const tooYoung = new Date();
    tooYoung.setUTCFullYear(tooYoung.getUTCFullYear() - 17);

    const result = upsertProfileSchema.safeParse({
      ...validProfile,
      birthDate: tooYoung.toISOString().slice(0, 10),
    });

    assert.equal(result.success, false);
  });

  it('принимает ровно 18 лет', () => {
    const exactly18 = new Date();
    exactly18.setUTCFullYear(exactly18.getUTCFullYear() - 18);
    exactly18.setUTCDate(exactly18.getUTCDate() - 1);

    const result = upsertProfileSchema.safeParse({
      ...validProfile,
      birthDate: exactly18.toISOString().slice(0, 10),
    });

    assert.equal(result.success, true);
  });

  it('требует обе координаты сразу', () => {
    assert.equal(
      upsertProfileSchema.safeParse({ ...validProfile, latitude: 55.75 }).success,
      false,
    );
    assert.equal(
      upsertProfileSchema.safeParse({ ...validProfile, longitude: 37.61 }).success,
      false,
    );
    assert.equal(
      upsertProfileSchema.safeParse({ ...validProfile, latitude: 55.75, longitude: 37.61 }).success,
      true,
    );
  });

  it('не даёт задать minAge больше maxAge', () => {
    const result = upsertProfileSchema.safeParse({ ...validProfile, minAge: 40, maxAge: 30 });

    assert.equal(result.success, false);
  });

  it('отклоняет координаты вне диапазона', () => {
    assert.equal(
      upsertProfileSchema.safeParse({ ...validProfile, latitude: 91, longitude: 0 }).success,
      false,
    );
    assert.equal(
      upsertProfileSchema.safeParse({ ...validProfile, latitude: 0, longitude: 181 }).success,
      false,
    );
  });

  it('отклоняет неизвестный пол', () => {
    assert.equal(
      upsertProfileSchema.safeParse({ ...validProfile, gender: 'robot' }).success,
      false,
    );
  });
});

describe('userIdParamSchema', () => {
  it('принимает uuid и отклоняет мусор', () => {
    assert.equal(
      userIdParamSchema.safeParse({ userId: '0feceb66-1b15-453c-953a-8910bbc4d06d' }).success,
      true,
    );
    assert.equal(userIdParamSchema.safeParse({ userId: 'not-a-uuid' }).success, false);
  });
});
