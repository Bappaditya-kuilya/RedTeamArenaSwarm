import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPatchAtomically, type Diagnose } from './patch.ts';
import type { CodeDiagnostic } from '../src/types/ide.ts';

const verified = (code: string, line: number): CodeDiagnostic => ({
  id: code,
  source: 'typescript',
  severity: 'error',
  code,
  filePath: 'src/app.ts',
  line,
  column: 1,
  title: code,
  message: code,
  agentId: 'tsc',
  agentName: 'TypeScript',
  agentColor: '#3178c6',
  explanation: '',
  fixed: false,
});

const beforeFiles = { 'src/app.ts': 'const n = 1;\n' };

test('keeps a patch when the target error is gone and no new verified error appears', async () => {
  const diagnose: Diagnose = async () => [];
  const result = await applyPatchAtomically({
    fileContents: beforeFiles,
    beforeDiagnostics: [verified('TS1001', 1)],
    manualEdit: { filePath: 'src/app.ts', content: 'const n = 2;\n' },
    diagnose,
  });

  assert.equal(result.verification, 'verified');
  assert.equal(result.updatedFiles['src/app.ts'], 'const n = 2;\n');
});

test('reverts a patch that introduces a new verified error', async () => {
  const diagnose: Diagnose = async () => [verified('TS2002', 1)];
  const result = await applyPatchAtomically({
    fileContents: beforeFiles,
    beforeDiagnostics: [verified('TS1001', 1)],
    manualEdit: { filePath: 'src/app.ts', content: 'const n = 2;\n' },
    diagnose,
  });

  assert.equal(result.verification, 'reverted');
  assert.deepEqual(result.updatedFiles, {});
  assert.equal(result.restoredFiles['src/app.ts'], 'const n = 1;\n');
});

test('reverts when the target verified diagnostic is still present', async () => {
  const diagnose: Diagnose = async () => [verified('TS1001', 1)];
  const result = await applyPatchAtomically({
    fileContents: beforeFiles,
    beforeDiagnostics: [verified('TS1001', 1)],
    diagnosticId: 'TS1001',
    manualEdit: { filePath: 'src/app.ts', content: 'const n = 2;\n' },
    diagnose,
  });

  assert.equal(result.verification, 'reverted');
  assert.deepEqual(result.updatedFiles, {});
});
