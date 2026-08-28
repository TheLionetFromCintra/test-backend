import { z } from 'zod';

export const MIN_AGE = 18;
export const MAX_AGE = 100;
export const MAX_SEARCH_RADIUS_KM = 500;

export const calculateAge = (isoDate: string, now = new Date()): number => {
  const birth = new Date(`${isoDate}T00:00:00Z`);
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth();

  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }

  return age;
};

const isAgeWithinRange = (isoDate: string): boolean => {
  const age = calculateAge(isoDate);

  return age >= MIN_AGE && age <= MAX_AGE;
};

const birthDateSchema = z.iso.date().refine(isAgeWithinRange, {
  message: `Age must be between ${String(MIN_AGE)} and ${String(MAX_AGE)} years`,
});

export const upsertProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(50),
    birthDate: birthDateSchema,
    gender: z.enum(['male', 'female', 'other']),
    interestedIn: z.enum(['male', 'female', 'everyone']),
    bio: z.string().trim().max(500).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    minAge: z.number().int().min(MIN_AGE).max(MAX_AGE).default(MIN_AGE),
    maxAge: z.number().int().min(MIN_AGE).max(MAX_AGE).default(MAX_AGE),
    searchRadiusKm: z.number().int().min(1).max(MAX_SEARCH_RADIUS_KM).default(50),
  })
  .refine((data) => data.minAge <= data.maxAge, {
    message: 'minAge must be less than or equal to maxAge',
    path: ['minAge'],
  })
  .refine((data) => (data.latitude === undefined) === (data.longitude === undefined), {
    message: 'latitude and longitude must be provided together',
    path: ['latitude'],
  });

export const userIdParamSchema = z.object({
  userId: z.uuid(),
});

export type UpsertProfileInput = z.infer<typeof upsertProfileSchema>;
