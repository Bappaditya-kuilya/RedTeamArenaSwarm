import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChildEnv, runTrusted } from './sandbox.ts';

test('buildChildEnv drops inherited secrets and keeps only the allowlist', () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'super-secret';
  try {
    const env = buildChildEnv('/tmp/swarm-home');
    assert.equal(env.GEMINI_API_KEY, undefined);
    assert.equal(env.HOME, '/tmp/swarm-home');
    assert.equal(env.CI, '1');
    assert.equal(env.NODE_ENV, 'test');
    assert.ok(env.PATH);
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});

test('runTrusted executes a fixed spec without the parent environment', async () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'super-secret';
  try {
    const result = await runTrusted(
      {
        argv: [process.execPath, '-e', "process.stdout.write(String(process.env.GEMINI_API_KEY || 'clean'))"],
        timeoutMs: 10_000,
        maxBufferBytes: 1024,
      },
      process.cwd()
    );
    assert.equal(result.stdout, 'clean');
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});
