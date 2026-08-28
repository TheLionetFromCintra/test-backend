import { closePool, pool } from '../src/db/pool.js';

const TOTAL = Number(process.argv[2] ?? 50_000);
const BATCH = 1_000;

const CITIES = [
  { name: 'Moscow', lat: 55.75, lon: 37.61 },
  { name: 'Saint Petersburg', lat: 59.94, lon: 30.31 },
  { name: 'Kazan', lat: 55.79, lon: 49.11 },
  { name: 'Novosibirsk', lat: 55.03, lon: 82.92 },
  { name: 'Sochi', lat: 43.6, lon: 39.73 },
];

const GENDERS = ['male', 'female', 'other'] as const;
const PREFERENCES = ['male', 'female', 'everyone'] as const;

const pick = <T>(items: readonly T[]): T => {
  const index = Math.floor(Math.random() * items.length);
  const item = items[index];

  if (item === undefined) {
    throw new Error('Cannot pick from an empty list');
  }

  return item;
};

const randomBirthDate = (): string => {
  const age = 18 + Math.floor(Math.random() * 42);
  const date = new Date();

  date.setUTCFullYear(date.getUTCFullYear() - age);
  date.setUTCMonth(Math.floor(Math.random() * 12));
  date.setUTCDate(1 + Math.floor(Math.random() * 28));

  return date.toISOString().slice(0, 10);
};

const seed = async (): Promise<void> => {
  const startedAt = Date.now();
  console.info(`seeding ${String(TOTAL)} profiles...`);

  for (let offset = 0; offset < TOTAL; offset += BATCH) {
    const size = Math.min(BATCH, TOTAL - offset);
    const emails: string[] = [];
    const names: string[] = [];
    const birthDates: string[] = [];
    const genders: string[] = [];
    const preferences: string[] = [];
    const latitudes: number[] = [];
    const longitudes: number[] = [];

    for (let i = 0; i < size; i += 1) {
      const index = offset + i;
      const city = pick(CITIES);

      emails.push(`seed_${String(index)}_${String(Date.now())}@seed.local`);
      names.push(`Seed User ${String(index)}`);
      birthDates.push(randomBirthDate());
      genders.push(pick(GENDERS));
      preferences.push(pick(PREFERENCES));
      // Разброс ±0.9° вокруг центра города — примерно ±100 км.
      latitudes.push(Number((city.lat + (Math.random() - 0.5) * 1.8).toFixed(5)));
      longitudes.push(Number((city.lon + (Math.random() - 0.5) * 1.8).toFixed(5)));
    }

    await pool.query(
      `WITH input AS (
         SELECT * FROM unnest(
           $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::float8[], $7::float8[]
         ) AS t(email, display_name, birth_date, gender, interested_in, latitude, longitude)
       ),
       inserted AS (
         INSERT INTO users (email, password_hash)
         SELECT email, '$argon2id$seed-not-a-real-hash' FROM input
         RETURNING id, email
       )
       INSERT INTO profiles (
         user_id, display_name, birth_date, gender, interested_in, latitude, longitude
       )
       SELECT
         inserted.id,
         input.display_name,
         input.birth_date::date,
         input.gender::gender,
         input.interested_in::gender_preference,
         input.latitude,
         input.longitude
       FROM inserted
       JOIN input ON input.email = inserted.email`,
      [emails, names, birthDates, genders, preferences, latitudes, longitudes],
    );

    if ((offset / BATCH) % 10 === 0) {
      console.info(`  ${String(offset + size)} / ${String(TOTAL)}`);
    }
  }

  console.info(`done in ${String(Date.now() - startedAt)} ms`);
};

try {
  await seed();
} finally {
  await closePool();
}
