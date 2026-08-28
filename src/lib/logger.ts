import pino, { type Logger, type LoggerOptions } from 'pino';

import { isProduction } from '../config/env.js';

export const loggerOptions = (name: string): LoggerOptions =>
  isProduction
    ? { name }
    : {
        name,
        level: 'debug',
        transport: {
          target: 'pino-pretty',
          options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
        },
      };

export const createLogger = (name: string): Logger => pino(loggerOptions(name));
