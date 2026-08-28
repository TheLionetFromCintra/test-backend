import { createHash, randomBytes } from 'node:crypto';

import { unauthorized } from '@tinder/shared';

import { env } from '../../config/env.js';
import { withTransaction } from '../../db.js';
import {
  findRefreshToken,
  insertRefreshToken,
  revokeAllUserTokens,
  revokeRefreshToken,
} from './auth.repository.js';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

const expiryDate = (): Date => new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);

export const issueRefreshToken = async (userId: string): Promise<IssuedRefreshToken> => {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = expiryDate();

  await withTransaction((client) =>
    insertRefreshToken(client, userId, hashToken(token), expiresAt),
  );

  return { token, expiresAt };
};

export interface RotatedToken extends IssuedRefreshToken {
  userId: string;
}

export const rotateRefreshToken = async (token: string): Promise<RotatedToken> => {
  const stored = await findRefreshToken(hashToken(token));

  if (!stored) {
    throw unauthorized('INVALID_REFRESH_TOKEN', 'Refresh token is invalid');
  }

  if (stored.revoked_at) {
    // Токен уже заменён ротацией, но им снова пользуются — значит копия у кого-то ещё.
    if (stored.replaced_by) {
      await revokeAllUserTokens(stored.user_id);

      throw unauthorized(
        'REFRESH_TOKEN_REUSED',
        'Refresh token was already used, all sessions revoked',
      );
    }

    throw unauthorized('REFRESH_TOKEN_REVOKED', 'Refresh token was revoked');
  }

  if (stored.expires_at.getTime() < Date.now()) {
    throw unauthorized('REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
  }

  const nextToken = randomBytes(32).toString('base64url');
  const expiresAt = expiryDate();

  await withTransaction(async (client) => {
    const nextId = await insertRefreshToken(
      client,
      stored.user_id,
      hashToken(nextToken),
      expiresAt,
    );

    await revokeRefreshToken(client, stored.id, nextId);
  });

  return { token: nextToken, expiresAt, userId: stored.user_id };
};

export const revokeRefreshTokenByValue = async (token: string): Promise<void> => {
  const stored = await findRefreshToken(hashToken(token));

  if (!stored || stored.revoked_at) {
    return;
  }

  await withTransaction((client) => revokeRefreshToken(client, stored.id, null));
};

export const revokeAllSessions = async (userId: string): Promise<number> =>
  revokeAllUserTokens(userId);
