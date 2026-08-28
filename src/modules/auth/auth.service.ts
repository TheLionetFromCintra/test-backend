import argon2 from 'argon2';

import { conflict, unauthorized } from '../../lib/errors.js';
import { findUserByEmail, insertUser, type UserRow } from './auth.repository.js';
import type { Credentials } from './auth.schemas.js';

const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} satisfies argon2.HashOptions;

export interface PublicUser {
  id: string;
  email: string;
  createdAt: Date;
}

export const toPublicUser = (row: UserRow): PublicUser => ({
  id: row.id,
  email: row.email,
  createdAt: row.created_at,
});

export const register = async ({ email, password }: Credentials): Promise<PublicUser> => {
  const passwordHash = await argon2.hash(password, HASH_OPTIONS);
  const user = await insertUser(email, passwordHash);

  if (!user) {
    throw conflict('EMAIL_TAKEN', 'Email is already registered');
  }

  return toPublicUser(user);
};

export const verifyCredentials = async ({ email, password }: Credentials): Promise<PublicUser> => {
  const user = await findUserByEmail(email);

  if (!user) {
    await argon2.hash(password, HASH_OPTIONS);
    throw unauthorized('INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const passwordMatches = await argon2.verify(user.password_hash, password);

  if (!passwordMatches) {
    throw unauthorized('INVALID_CREDENTIALS', 'Invalid email or password');
  }

  return toPublicUser(user);
};
