/** Помилка прикладного рівня з HTTP-статусом і машиночитним кодом. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what = 'Ресурс') => new AppError(404, 'NOT_FOUND', `${what} не знайдено`);
export const unauthorized = () => new AppError(401, 'UNAUTHORIZED', 'Потрібна авторизація');
export const badRequest = (message: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', message, details);
export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);
