import { closePool, pool, query } from '../src/db/pool.js';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const createUser = async (label: string): Promise<string> => {
  const result = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash) VALUES ($1, 'x') RETURNING id`,
    [`race_${label}_${String(Date.now())}_${String(Math.random())}@race.local`],
  );
  const row = result.rows[0];
  if (!row) throw new Error('user not created');
  return row.id;
};

/**
 * Наивная схема из ролика: на каждый лайк своя строка, затем отдельный SELECT
 * проверяет встречный лайк. Две параллельные транзакции не видят незакоммиченных
 * изменений друг друга — совпадение теряется.
 */
const naiveLike = async (from: string, to: string, delayMs: number): Promise<boolean> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO swipes_naive (from_user, to_user) VALUES ($1, $2)', [from, to]);
    await sleep(delayMs);
    const found = await client.query(
      'SELECT 1 FROM swipes_naive WHERE from_user = $1 AND to_user = $2',
      [to, from],
    );
    await client.query('COMMIT');
    return found.rowCount === 1;
  } finally {
    client.release();
  }
};

/** Наша схема: пара живёт в одной строке, INSERT ... ON CONFLICT ... RETURNING атомарен. */
const pairLike = async (viewer: string, target: string): Promise<boolean> => {
  const [a, b] = viewer < target ? [viewer, target] : [target, viewer];
  const viewerIsA = viewer === a;

  const result = await query<{ matched_at: Date | null }>(
    `INSERT INTO swipes (user_a, user_b, decision_a, decision_b)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_a, user_b) DO UPDATE SET
       decision_a = COALESCE(EXCLUDED.decision_a, swipes.decision_a),
       decision_b = COALESCE(EXCLUDED.decision_b, swipes.decision_b),
       matched_at = CASE
         WHEN COALESCE(EXCLUDED.decision_a, swipes.decision_a)
          AND COALESCE(EXCLUDED.decision_b, swipes.decision_b)
         THEN COALESCE(swipes.matched_at, now())
         ELSE swipes.matched_at
       END,
       updated_at = now()
     RETURNING matched_at`,
    [a, b, viewerIsA ? true : null, viewerIsA ? null : true],
  );

  return result.rows[0]?.matched_at !== null && result.rows[0]?.matched_at !== undefined;
};

const run = async (): Promise<void> => {
  await query(`CREATE TABLE IF NOT EXISTS swipes_naive (
    from_user uuid NOT NULL, to_user uuid NOT NULL, PRIMARY KEY (from_user, to_user))`);

  const ROUNDS = 20;
  let naiveLost = 0;
  let pairLost = 0;

  console.info(`Гоняем ${String(ROUNDS)} пар, каждая лайкает друг друга одновременно.\n`);

  for (let i = 0; i < ROUNDS; i++) {
    const [alice, bob] = [await createUser('a'), await createUser('b')];

    const [naiveOne, naiveTwo] = await Promise.all([
      naiveLike(alice, bob, 40),
      naiveLike(bob, alice, 40),
    ]);
    if (!naiveOne && !naiveTwo) naiveLost += 1;

    const [pairOne, pairTwo] = await Promise.all([pairLike(alice, bob), pairLike(bob, alice)]);
    if (!pairOne && !pairTwo) pairLost += 1;
  }

  console.info(
    `наивная схема (две строки + SELECT):  матч потерян в ${String(naiveLost)} из ${String(ROUNDS)}`,
  );
  console.info(
    `схема с парой в одной строке:         матч потерян в ${String(pairLost)} из ${String(ROUNDS)}`,
  );

  await query('DROP TABLE swipes_naive');
};

try {
  await run();
} finally {
  await closePool();
}
