export const required = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required env variable: ${name}`);
  }

  return value;
};

export const optional = (name: string, fallback: string): string => process.env[name] ?? fallback;

// Number('abc') молча даёт NaN, а с ним сервис поднимается и ломается позже и не там.
export const numeric = (name: string, fallback: number): number => {
  const raw = process.env[name];

  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Env variable ${name} must be a non-negative integer, got: ${raw}`);
  }

  return value;
};

export const isProduction = (): boolean => process.env.NODE_ENV === 'production';
