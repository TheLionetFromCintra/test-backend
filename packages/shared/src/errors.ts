export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (code: string, message: string): HttpError =>
  new HttpError(400, code, message);

export const unauthorized = (code: string, message: string): HttpError =>
  new HttpError(401, code, message);

export const notFound = (code: string, message: string): HttpError =>
  new HttpError(404, code, message);

export const conflict = (code: string, message: string): HttpError =>
  new HttpError(409, code, message);
