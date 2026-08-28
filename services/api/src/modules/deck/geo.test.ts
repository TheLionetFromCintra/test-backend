import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { boundingBox, distanceKm } from './geo.js';

describe('boundingBox', () => {
  it('на экваторе дельты по широте и долготе совпадают', () => {
    const box = boundingBox(0, 0, 111.32);

    assert.ok(Math.abs(box.maxLatitude - 1) < 0.001);
    assert.ok(Math.abs(box.maxLongitude - 1) < 0.001);
  });

  it('на широте 60° градус долготы вдвое короче, поэтому дельта вдвое больше', () => {
    const equator = boundingBox(0, 0, 100);
    const north = boundingBox(60, 0, 100);

    const equatorWidth = equator.maxLongitude - equator.minLongitude;
    const northWidth = north.maxLongitude - north.minLongitude;

    assert.ok(Math.abs(northWidth / equatorWidth - 2) < 0.01);
  });

  it('дельта по широте от широты не зависит', () => {
    const equator = boundingBox(0, 0, 100);
    const north = boundingBox(60, 0, 100);

    assert.ok(
      Math.abs(
        equator.maxLatitude - equator.minLatitude - (north.maxLatitude - north.minLatitude),
      ) < 1e-9,
    );
  });

  it('не вылезает за пределы координатной сетки', () => {
    const box = boundingBox(89, 179, 500);

    assert.ok(box.maxLatitude <= 90);
    assert.ok(box.minLatitude >= -90);
    assert.ok(box.maxLongitude <= 180);
    assert.ok(box.minLongitude >= -180);
  });
});

describe('distanceKm', () => {
  it('расстояние до самой себя равно нулю', () => {
    assert.equal(distanceKm(55.75, 37.61, 55.75, 37.61), 0);
  });

  it('Москва — Санкт-Петербург примерно 635 км', () => {
    const distance = distanceKm(55.7558, 37.6173, 59.9311, 30.3609);

    assert.ok(distance > 620 && distance < 650, `получили ${String(distance)} км`);
  });

  it('симметрично', () => {
    assert.equal(distanceKm(55.75, 37.61, 59.93, 30.36), distanceKm(59.93, 30.36, 55.75, 37.61));
  });

  it('градус широты — это примерно 111 км в любой точке', () => {
    assert.ok(Math.abs(distanceKm(0, 0, 1, 0) - 111.2) < 1);
    assert.ok(Math.abs(distanceKm(60, 30, 61, 30) - 111.2) < 1);
  });
});
