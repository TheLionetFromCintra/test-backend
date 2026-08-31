import { type FastifyRequest } from 'fastify';

import { HttpError } from './errors.js';

// Пара «IP + владелец токена»: по одному IP сидит целый NAT, а токен перевыпускается.
export const rateLimitKey = (request: FastifyRequest): string => {
  const header = request.headers.authorization;

  if (!header?.startsWith('Bearer ')) {
    return request.ip;
  }

  try {
    // Подпись обязательна: по неподписанному payload любой sub давал бы новое ведро.
    const { sub } = request.server.jwt.verify<{ sub: string }>(header.slice(7));

    return `${request.ip}:${sub}`;
  } catch {
    return request.ip;
  }
};

export interface RateLimitContext {
  after: string;
  max: number;
}

// Плагин бросает результат билдера как ошибку — отдаём HttpError ради общего формата.
export const rateLimitError = (_request: FastifyRequest, context: RateLimitContext): HttpError =>
  new HttpError(429, 'RATE_LIMITED', `Too many requests, retry in ${context.after}`);
