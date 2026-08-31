import { createHash, randomBytes } from 'node:crypto';

import { unauthorized } from '@tinder/shared';
import type pg from 'pg';

import { env } from '../../config/env.js';
import { withTransaction } from '../../db.js';
import {
  findRefreshToken,
  insertRefreshToken,
  lockRefreshToken,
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

type RotationOutcome =
  | { status: 'rotated'; userId: string }
  | { status: 'reused'; userId: string }
  | { status: 'revoked' }
  | { status: 'expired' }
  | { status: 'unknown' };

// Проверка и замена — одной транзакцией: иначе две параллельные ротации одного
// токена обе проходят проверку и обе выдают валидную пару.
const rotate = async (
  client: pg.PoolClient,
  tokenHash: string,
  nextTokenHash: string,
  expiresAt: Date,
): Promise<RotationOutcome> => {
  const stored = await lockRefreshToken(client, tokenHash);

  if (!stored) {
    return { status: 'unknown' };
  }

  if (stored.revoked_at) {
    // Токен уже заменён ротацией, но им снова пользуются — значит копия у кого-то ещё.
    return stored.replaced_by
      ? { status: 'reused', userId: stored.user_id }
      : { status: 'revoked' };
  }

  if (stored.expires_at.getTime() < Date.now()) {
    return { status: 'expired' };
  }

  const nextId = await insertRefreshToken(client, stored.user_id, nextTokenHash, expiresAt);

  await revokeRefreshToken(client, stored.id, nextId);

  return { status: 'rotated', userId: stored.user_id };
};

export const rotateRefreshToken = async (token: string): Promise<RotatedToken> => {
  const nextToken = randomBytes(32).toString('base64url');
  const expiresAt = expiryDate();
  const outcome = await withTransaction((client) =>
    rotate(client, hashToken(token), hashToken(nextToken), expiresAt),
  );

  switch (outcome.status) {
    case 'rotated':
      return { token: nextToken, expiresAt, userId: outcome.userId };

    case 'reused':
      // Отдельной транзакцией: та, что нашла кражу, откатится вместе с throw.
      await revokeAllUserTokens(outcome.userId);

      throw unauthorized(
        'REFRESH_TOKEN_REUSED',
        'Refresh token was already used, all sessions revoked',
      );

    case 'revoked':
      throw unauthorized('REFRESH_TOKEN_REVOKED', 'Refresh token was revoked');

    case 'expired':
      throw unauthorized('REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');

    case 'unknown':
      throw unauthorized('INVALID_REFRESH_TOKEN', 'Refresh token is invalid');
  }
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
