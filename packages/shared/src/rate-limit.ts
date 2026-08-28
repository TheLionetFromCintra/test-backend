import { type FastifyRequest } from 'fastify';

import { HttpError } from './errors.js';

// Пара «IP + владелец токена»: по одному IP сидит целый NAT, а токен перевыпускается.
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

// Плагин бросает результат билдера как ошибку — отдаём HttpError ради общего формата.
export const rateLimitError = (_request: FastifyRequest, context: RateLimitContext): HttpError =>
  new HttpError(429, 'RATE_LIMITED', `Too many requests, retry in ${context.after}`);
