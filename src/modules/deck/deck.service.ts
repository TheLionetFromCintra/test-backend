import { notFound } from '../../lib/errors.js';
import { findProfileByUserId, type ProfileRow } from '../profile/profile.repository.js';
import { calculateAge } from '../profile/profile.schemas.js';
import { countCachedCards, pushCards, readCursor, takeCards } from './deck.cache.js';
import { findDeckCandidates } from './deck.repository.js';
import { type DeckCursor } from './deck.schemas.js';
import { boundingBox, distanceKm } from './geo.js';

const REFILL_BATCH = 100;
const OVERFETCH_FACTOR = 2;

export interface DeckCard {
  userId: string;
  displayName: string;
  age: number;
  gender: ProfileRow['gender'];
  bio: string | null;
  distanceKm: number | null;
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
  const viewerLocation = latitude === null || longitude === null ? null : { latitude, longitude };

  const fetchLimit = viewerLocation ? REFILL_BATCH * OVERFETCH_FACTOR : REFILL_BATCH;

  const rows = await findDeckCandidates({
    viewerId: viewer.user_id,
    viewerGender: viewer.gender,
    viewerAge: calculateAge(viewer.birth_date),
    interestedIn: viewer.interested_in,
    minAge: viewer.min_age,
    maxAge: viewer.max_age,
    box: viewerLocation
      ? boundingBox(viewerLocation.latitude, viewerLocation.longitude, viewer.search_radius_km)
      : null,
    cursor,
    limit: fetchLimit,
  });

  const cards = rows
    .map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      age: calculateAge(row.birth_date),
      gender: row.gender,
      bio: row.bio,
      distanceKm:
        viewerLocation && row.latitude !== null && row.longitude !== null
          ? distanceKm(
              viewerLocation.latitude,
              viewerLocation.longitude,
              row.latitude,
              row.longitude,
            )
          : null,
    }))
    .filter((card) => card.distanceKm === null || card.distanceKm <= viewer.search_radius_km);

  const lastScanned = rows.at(-1);
  const exhausted = rows.length < fetchLimit;

  return {
    cards,
    nextCursor:
      exhausted || !lastScanned
        ? null
        : { createdAt: lastScanned.created_at, userId: lastScanned.user_id },
  };
};

export const getDeck = async (viewerId: string, limit: number): Promise<Deck> => {
  let refilled = false;

  if ((await countCachedCards(viewerId)) < limit) {
    const viewer = await findProfileByUserId(viewerId);

    if (!viewer) {
      throw notFound('PROFILE_NOT_FOUND', 'Fill in your profile before requesting a deck');
    }

    const cursor = await readCursor(viewerId);
    const batch = await buildBatch(viewer, cursor);

    await pushCards(viewerId, batch.cards, batch.nextCursor);
    refilled = true;
  }

  const cards = await takeCards(viewerId, limit);

  return { cards, remaining: await countCachedCards(viewerId), refilled };
};
