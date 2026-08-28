export const required = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required env variable: ${name}`);
  }

  return value;
};

export const optional = (name: string, fallback: string): string => process.env[name] ?? fallback;

export const isProduction = (): boolean => process.env.NODE_ENV === 'production';
