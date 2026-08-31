import pg from 'pg';

export type PoolErrorHandler = (error: Error) => void;

export interface Db {
  pool: pg.Pool;
  query: <T extends pg.QueryResultRow>(
    text: string,
    params?: unknown[],
  ) => Promise<pg.QueryResult<T>>;
  withTransaction: <T>(fn: (client: pg.PoolClient) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
}

export interface DbOptions {
  max?: number;
  onError?: PoolErrorHandler;
}

export const createDb = (connectionString: string, { max = 10, onError }: DbOptions = {}): Db => {
  const pool = new pg.Pool({
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  // Без слушателя обрыв простаивающего соединения роняет процесс целиком.
  pool.on('error', (error) => {
    onError?.(error);
  });

  const query = async <T extends pg.QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<T>> => pool.query<T>(text, params);

  const withTransaction = async <T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');

      return result;
    } catch (error) {
      await client.query('ROLLBACK');

      throw error;
    } finally {
      client.release();
    }
  };

  return { pool, query, withTransaction, close: () => pool.end() };
};
