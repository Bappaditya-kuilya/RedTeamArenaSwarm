import test from 'node:test';
import assert from 'node:assert/strict';
import { publicError } from './errors.ts';

test('publicError replaces raw error details with a stable code and correlation id', () => {
  const secret = 'GEMINI_API_KEY=leaked /tmp/swarm-workspaces/abc';
  const result = publicError(new Error(secret), 'Failed to import repository.', 'IMPORT_FAILED');

  assert.equal(result.error, 'Failed to import repository.');
  assert.equal(result.code, 'IMPORT_FAILED');
  assert.match(result.correlationId, /^[0-9a-f]{8}$/);
  assert.equal(JSON.stringify(result).includes(secret), false);
});
