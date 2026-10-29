import type { ApiError } from '../../shared/types';

/**
 * Structured application error carrying an HTTP status and an actionable hint.
 * Routes serialize these into the shared `ApiError` body shape.
 */
export class AppError extends Error {
  readonly status: number;
  readonly hint?: string;

  constructor(message: string, opts: { status?: number; hint?: string } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = opts.status ?? 500;
    this.hint = opts.hint;
  }

  toBody(): ApiError {
    return { ok: false, error: this.message, ...(this.hint ? { hint: this.hint } : {}) };
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
