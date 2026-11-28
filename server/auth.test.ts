import test from 'node:test';
import assert from 'node:assert/strict';
import { isAuthorized, isOriginAllowed } from './auth.ts';

test('isOriginAllowed accepts only exact configured origins', () => {
  const allowed = new Set(['http://localhost:3000', 'https://app.example.com']);
  assert.equal(isOriginAllowed('http://localhost:3000', allowed), true);
  assert.equal(isOriginAllowed('https://evil.vercel.app', allowed), false);
  assert.equal(isOriginAllowed('https://app.example.com.evil.test', allowed), false);
  assert.equal(isOriginAllowed(undefined, allowed), false);
});

test('isAuthorized allows local access when no token is configured', () => {
  assert.equal(isAuthorized(undefined, undefined), true);
  assert.equal(isAuthorized('Bearer anything', undefined), true);
});

test('isAuthorized requires an exact bearer token when one is configured', () => {
  assert.equal(isAuthorized('Bearer correct-token', 'correct-token'), true);
  assert.equal(isAuthorized('Bearer wrong-token', 'correct-token'), false);
  assert.equal(isAuthorized(undefined, 'correct-token'), false);
  assert.equal(isAuthorized('correct-token', 'correct-token'), false);
});
