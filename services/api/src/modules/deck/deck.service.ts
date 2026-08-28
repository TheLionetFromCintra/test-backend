import { randomUUID } from 'node:crypto';

import { createLogger, notFound } from '@tinder/shared';

import { signedUrl } from '../../storage.js';
import { findCoverPhotos } from '../photo/photo.repository.js';
import { findProfileByUserId, type ProfileRow } from '../profile/profile.repository.js';
import { calculateAge } from '../profile/profile.schemas.js';
import {
  acquireRefillLock,
  countCachedCards,
  pushCards,
  readCursor,
  releaseRefillLock,
  takeCards,
} from './deck.cache.js';
import { findDeckCandidates } from './deck.repository.js';
import { type DeckCursor } from './deck.schemas.js';

const REFILL_BATCH = 100;
const REFILL_THRESHOLD = 30;
const LOCK_WAIT_ATTEMPTS = 20;
const LOCK_WAIT_DELAY_MS = 50;

const log = createLogger('deck');

export interface DeckCard {
  userId: string;
  displayName: string;
  age: number;
  gender: ProfileRow['gender'];
  bio: string | null;
  distanceKm: number | null;
  photoUrl: string | null;
}

export interface Deck {
  cards: DeckCard[];
  remaining: number;
  refilled: boolean;
}

const buildBatch = async (
  viewer: ProfileRow,
  cursor: DeckCursor | null,
): Promise<{ cards: DeckCard[]; nextCursor: DeckCursor | null }> => {
  const { latitude, longitude } = viewer;

  const rows = await findDeckCandidates({
    viewerId: viewer.user_id,
    viewerGender: viewer.gender,
    viewerAge: calculateAge(viewer.birth_date),
    interestedIn: viewer.interested_in,
    minAge: viewer.min_age,
    maxAge: viewer.max_age,
    location:
      latitude === null || longitude === null
        ? null
        : { latitude, longitude, radiusKm: viewer.search_radius_km },
    cursor,
    limit: REFILL_BATCH,
  });

  // Ссылки подписываем при сборке батча: он живёт в кеше час, а ссылка — столько же.
  const covers = new Map(
    (await findCoverPhotos(rows.map((row) => row.user_id))).map((photo) => [
      photo.user_id,
      photo.storage_key,
    ]),
  );

  const cards = await Promise.all(
    rows.map(async (row) => {
      const key = covers.get(row.user_id);

      return {
        userId: row.user_id,
        displayName: row.display_name,
        age: calculateAge(row.birth_date),
        gender: row.gender,
        bio: row.bio,
        distanceKm: row.distance_km,
        photoUrl: key ? await signedUrl(key) : null,
      };
    }),
  );

  const lastScanned = rows.at(-1);
  const exhausted = rows.length < REFILL_BATCH;

  return {
    cards,
    nextCursor:
      exhausted || !lastScanned
        ? null
        : { createdAt: lastScanned.created_at, userId: lastScanned.user_id },
  };
};

const refill = async (viewerId: string): Promise<boolean> => {
  const token = randomUUID();

  // Лок не даёт двум запросам собрать один и тот же батч дважды.
  if (!(await acquireRefillLock(viewerId, token))) {
    return false;
  }

  try {
    const viewer = await findProfileByUserId(viewerId);

    if (!viewer) {
      throw notFound('PROFILE_NOT_FOUND', 'Fill in your profile before requesting a deck');
    }

    const batch = await buildBatch(viewer, await readCursor(viewerId));

    await pushCards(viewerId, batch.cards, batch.nextCursor);

    return true;
  } finally {
    await releaseRefillLock(viewerId, token);
  }
};

// Лок держит кто-то другой: ждём, пока он наполнит кеш, иначе вернём пустую колоду.
const waitForCards = async (viewerId: string): Promise<void> => {
  for (let attempt = 0; attempt < LOCK_WAIT_ATTEMPTS; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_DELAY_MS));

    if ((await countCachedCards(viewerId)) > 0) {
      return;
    }
  }

  log.warn({ viewerId }, 'gave up waiting for concurrent refill');
};

export const getDeck = async (viewerId: string, limit: number): Promise<Deck> => {
  const cached = await countCachedCards(viewerId);
  let refilled = false;

  if (cached < limit) {
    refilled = await refill(viewerId);

    if (!refilled) {
      await waitForCards(viewerId);
    }
  } else if (cached - limit < REFILL_THRESHOLD) {
    // Запас на исходе — досбор идёт в фоне, ответ его не ждёт.
    void refill(viewerId).catch((error: unknown) => {
      log.error({ viewerId, error }, 'background refill failed');
    });
  }

  const cards = await takeCards(viewerId, limit);

  return { cards, remaining: await countCachedCards(viewerId), refilled };
};
