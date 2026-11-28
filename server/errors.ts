import { randomUUID } from 'node:crypto';

export interface PublicError {
  error: string;
  code: string;
  correlationId: string;
}

export function publicError(err: unknown, fallback: string, code = 'INTERNAL_ERROR'): PublicError {
  const correlationId = randomUUID().slice(0, 8);
  const detail = err instanceof Error ? err.message : String(err);
  console.error(`[error ${correlationId}] ${detail}`);
  return { error: fallback, code, correlationId };
}
