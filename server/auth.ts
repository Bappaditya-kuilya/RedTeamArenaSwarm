import { timingSafeEqual } from 'node:crypto';

export function isOriginAllowed(origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  return Boolean(origin && allowed.has(origin));
}

export function isAuthorized(header: string | undefined, token: string | undefined): boolean {
  if (!token) return true;
  if (!header || !header.startsWith('Bearer ')) return false;

  const provided = Buffer.from(header.slice(7));
  const expected = Buffer.from(token);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
