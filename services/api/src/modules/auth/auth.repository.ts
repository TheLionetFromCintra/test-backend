import type pg from 'pg';

import { query } from '../../db.js';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

export const insertUser = async (email: string, passwordHash: string): Promise<UserRow | null> => {
  const result = await query<UserRow>(
    `INSERT INTO users (email, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (lower(email)) DO NOTHING
     RETURNING id, email, password_hash, created_at`,
    [email, passwordHash],
  );

  return result.rows[0] ?? null;
};

export const findUserByEmail = async (email: string): Promise<UserRow | null> => {
  const result = await query<UserRow>(
    `SELECT id, email, password_hash, created_at
     FROM users
     WHERE lower(email) = lower($1)`,
    [email],
  );

  return result.rows[0] ?? null;
};

export const findUserById = async (id: string): Promise<UserRow | null> => {
  const result = await query<UserRow>(
    `SELECT id, email, password_hash, created_at
     FROM users
     WHERE id = $1`,
    [id],
  );

  return result.rows[0] ?? null;
};

export interface RefreshTokenRow {
  id: string;
  user_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by: string | null;
}

export const insertRefreshToken = async (
  client: pg.PoolClient,
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<string> => {
  const result = await client.query<{ id: string }>(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [userId, tokenHash, expiresAt],
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error('Refresh token insert returned no rows');
  }

  return row.id;
};

export const findRefreshToken = async (tokenHash: string): Promise<RefreshTokenRow | null> => {
  const result = await query<RefreshTokenRow>(
    `SELECT id, user_id, expires_at, revoked_at, replaced_by FROM refresh_tokens WHERE token_hash = $1`,
    [tokenHash],
  );

  return result.rows[0] ?? null;
};

// FOR UPDATE: параллельная ротация того же токена ждёт и увидит его уже заменённым.
export const lockRefreshToken = async (
  client: pg.PoolClient,
  tokenHash: string,
): Promise<RefreshTokenRow | null> => {
  const result = await client.query<RefreshTokenRow>(
    `SELECT id, user_id, expires_at, revoked_at, replaced_by
     FROM refresh_tokens
     WHERE token_hash = $1
     FOR UPDATE`,
    [tokenHash],
  );

  return result.rows[0] ?? null;
};

export const revokeRefreshToken = async (
  client: pg.PoolClient,
  id: string,
  replacedBy: string | null,
): Promise<void> => {
  await client.query(
    `UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2 WHERE id = $1`,
    [id, replacedBy],
  );
};

export const revokeAllUserTokens = async (userId: string): Promise<number> => {
  const result = await query(
    `UPDATE refresh_tokens SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
  );

  return result.rowCount ?? 0;
};

export const deleteStaleRefreshTokens = async (graceDays: number): Promise<number> => {
  const result = await query(
    `DELETE FROM refresh_tokens
     WHERE expires_at < now() - make_interval(days => $1)
        OR revoked_at < now() - make_interval(days => $1)`,
    [graceDays],
  );

  return result.rowCount ?? 0;
};
