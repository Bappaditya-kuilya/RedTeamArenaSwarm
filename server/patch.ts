import { applyAllFixesToFiles, applyDiagnosticFixToContent } from '../src/engine/bugAnalyzer';
import type { CodeDiagnostic } from '../src/types/ide';

export type Diagnose = (fileContents: Record<string, string>) => Promise<CodeDiagnostic[]>;

export interface PatchInput {
  fileContents: Record<string, string>;
  beforeDiagnostics: CodeDiagnostic[];
  diagnose: Diagnose;
  diagnosticId?: string;
  applyAll?: boolean;
  manualEdit?: { filePath: string; content: string };
}

export interface PatchResult {
  updatedFiles: Record<string, string>;
  restoredFiles: Record<string, string>;
  diagnostics: CodeDiagnostic[];
  verification: 'verified' | 'reverted';
  appliedCount: number;
  regression: string | null;
}

const verifiedSignature = (d: CodeDiagnostic) =>
  `${d.source}:${d.code}:${d.filePath}:${d.line}`;

const isVerifiedError = (d: CodeDiagnostic) =>
  d.severity === 'error' && (d.source === 'typescript' || d.source === 'test');

function buildCandidate(input: PatchInput): Record<string, string> {
  const { fileContents, beforeDiagnostics, diagnosticId, applyAll, manualEdit } = input;
  const next: Record<string, string> = {};

  if (manualEdit && fileContents[manualEdit.filePath] !== undefined) {
    if (fileContents[manualEdit.filePath] !== manualEdit.content) {
      next[manualEdit.filePath] = manualEdit.content;
    }
    return next;
  }

  if (applyAll) {
    const result = applyAllFixesToFiles(
      fileContents,
      beforeDiagnostics.filter((d) => !d.fixed)
    );
    for (const [filePath, content] of Object.entries(result.updatedFiles)) {
      if (fileContents[filePath] !== undefined && fileContents[filePath] !== content) {
        next[filePath] = content;
      }
    }
    return next;
  }

  if (diagnosticId) {
    const target = beforeDiagnostics.find((d) => d.id === diagnosticId);
    if (target && fileContents[target.filePath] !== undefined && (target.suggestedLinePatch || target.suggestedFilePatch)) {
      const patched = applyDiagnosticFixToContent(fileContents[target.filePath], target);
      if (patched !== fileContents[target.filePath]) next[target.filePath] = patched;
    }
  }

  return next;
}

export async function applyPatchAtomically(input: PatchInput): Promise<PatchResult> {
  const { fileContents, beforeDiagnostics, diagnose } = input;
  const candidate = buildCandidate(input);
  const touched = Object.keys(candidate);
  if (touched.length === 0) {
    return {
      updatedFiles: {},
      restoredFiles: {},
      diagnostics: beforeDiagnostics,
      verification: 'verified',
      appliedCount: 0,
      regression: null,
    };
  }

  const after = await diagnose({ ...fileContents, ...candidate });
  const beforeKeys = new Set(
    beforeDiagnostics.filter(isVerifiedError).map(verifiedSignature)
  );
  const afterErrors = after.filter(isVerifiedError);
  const newErrors = afterErrors.filter((d) => !beforeKeys.has(verifiedSignature(d)));

  const targetIds = input.diagnosticId ? [input.diagnosticId] : [];
  const targetStillPresent = targetIds.some((id) =>
    afterErrors.some((d) => verifiedSignature(d) === id || d.id === id)
  );

  const regression = newErrors.length > 0
    ? `new verified error: ${newErrors[0].code} at ${newErrors[0].filePath}:${newErrors[0].line}`
    : targetStillPresent
      ? 'target verified diagnostic still present'
      : null;

  if (regression) {
    const restoredFiles: Record<string, string> = {};
    for (const filePath of touched) restoredFiles[filePath] = fileContents[filePath];
    return {
      updatedFiles: {},
      restoredFiles,
      diagnostics: after,
      verification: 'reverted',
      appliedCount: 0,
      regression,
    };
  }

  return {
    updatedFiles: candidate,
    restoredFiles: {},
    diagnostics: after,
    verification: 'verified',
    appliedCount: touched.length,
    regression: null,
  };
}
