import { notFound } from '../../lib/errors.js';
import { invalidateDeck } from '../deck/deck.cache.js';
import { findProfileByUserId, type ProfileRow, upsertProfile } from './profile.repository.js';
import { calculateAge, type UpsertProfileInput } from './profile.schemas.js';

export interface OwnProfile {
  userId: string;
  displayName: string;
  birthDate: string;
  age: number;
  gender: ProfileRow['gender'];
  interestedIn: ProfileRow['interested_in'];
  bio: string | null;
  latitude: number | null;
  longitude: number | null;
  minAge: number;
  maxAge: number;
  searchRadiusKm: number;
  updatedAt: Date;
}

export type PublicProfile = Omit<
  OwnProfile,
  'birthDate' | 'interestedIn' | 'latitude' | 'longitude' | 'minAge' | 'maxAge' | 'searchRadiusKm'
>;

const toOwnProfile = (row: ProfileRow): OwnProfile => ({
  userId: row.user_id,
  displayName: row.display_name,
  birthDate: row.birth_date,
  age: calculateAge(row.birth_date),
  gender: row.gender,
  interestedIn: row.interested_in,
  bio: row.bio,
  latitude: row.latitude,
  longitude: row.longitude,
  minAge: row.min_age,
  maxAge: row.max_age,
  searchRadiusKm: row.search_radius_km,
  updatedAt: row.updated_at,
});

const toPublicProfile = (row: ProfileRow): PublicProfile => {
  const {
    birthDate: _birthDate,
    interestedIn: _interestedIn,
    latitude: _latitude,
    longitude: _longitude,
    minAge: _minAge,
    maxAge: _maxAge,
    searchRadiusKm: _searchRadiusKm,
    ...rest
  } = toOwnProfile(row);

  return rest;
};

export const saveOwnProfile = async (
  userId: string,
  input: UpsertProfileInput,
): Promise<OwnProfile> => {
  const row = await upsertProfile(userId, input);

  // Предпочтения могли измениться — колода, собранная по старым, больше не валидна.
  await invalidateDeck(userId);

  return toOwnProfile(row);
};

export const getOwnProfile = async (userId: string): Promise<OwnProfile> => {
  const row = await findProfileByUserId(userId);

  if (!row) {
    throw notFound('PROFILE_NOT_FOUND', 'Profile is not filled in yet');
  }

  return toOwnProfile(row);
};

export const getPublicProfile = async (userId: string): Promise<PublicProfile> => {
  const row = await findProfileByUserId(userId);

  if (!row) {
    throw notFound('PROFILE_NOT_FOUND', 'Profile not found');
  }

  return toPublicProfile(row);
};
