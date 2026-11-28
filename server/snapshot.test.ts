import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readAllTextFiles } from './repoManager.ts';

test('readAllTextFiles omits secret files from the client snapshot', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'swarm-snapshot-'));
  try {
    await mkdir(path.join(dir, 'src'));
    await writeFile(path.join(dir, 'src', 'index.ts'), 'export const ok = true;\n');
    await writeFile(path.join(dir, '.env'), 'GEMINI_API_KEY=should-not-ship\n');
    await writeFile(path.join(dir, 'src', 'private.pem'), 'PRIVATE KEY');

    const { fileContents } = await readAllTextFiles(dir);

    assert.equal(fileContents['.env'], undefined);
    assert.equal(fileContents['src/private.pem'], undefined);
    assert.equal(fileContents['src/index.ts'], 'export const ok = true;\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
