import { z } from 'zod';

export const credentialsSchema = z.object({
  // trim до проверки формата, иначе email с пробелом отклоняется.
  email: z.string().trim().pipe(z.email().max(254)),
  password: z.string().min(8).max(128),
});

export type Credentials = z.infer<typeof credentialsSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});
