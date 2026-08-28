import { query } from '../../db/pool.js';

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
