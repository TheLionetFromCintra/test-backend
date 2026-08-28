import { z } from 'zod';

export const credentialsSchema = z.object({
  // trim обязан идти до проверки формата: иначе email, скопированный с пробелом,
  // не пройдёт валидацию вместо того, чтобы быть очищенным.
  email: z.string().trim().pipe(z.email().max(254)),
  password: z.string().min(8).max(128),
});

export type Credentials = z.infer<typeof credentialsSchema>;
