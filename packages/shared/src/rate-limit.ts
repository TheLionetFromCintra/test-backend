import { type FastifyRequest } from 'fastify';

import { HttpError } from './errors.js';

// Ключ лимита: пара «IP + владелец токена». Только по IP — душит всех за одним NAT,
// только по токену — обходится выпуском нового токена или его отсутствием.
export const rateLimitKey = (request: FastifyRequest): string => {
  const header = request.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = token?.split('.')[1];

  if (!payload) {
    return request.ip;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: unknown };

    return typeof decoded.sub === 'string' ? `${request.ip}:${decoded.sub}` : request.ip;
  } catch {
    return request.ip;
  }
};

export interface RateLimitContext {
  after: string;
  max: number;
}

// Плагин бросает результат билдера как ошибку, поэтому возвращаем наш HttpError:
// общий errorHandler отдаст 429 в том же формате, что и остальные ошибки.
export const rateLimitError = (_request: FastifyRequest, context: RateLimitContext): HttpError =>
  new HttpError(429, 'RATE_LIMITED', `Too many requests, retry in ${context.after}`);
