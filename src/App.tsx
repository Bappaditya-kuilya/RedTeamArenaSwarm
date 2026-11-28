import { useCallback, useEffect, useRef, useState } from 'react';
import { IdeDebuggerView } from './components/IdeDebuggerView';
import type {
  ApplyFixResponse,
  CodeDiagnostic,
  DebugRunResponse,
  DiagnosticVerificationStatus,
  GitFileStatus,
  RepoFileNode,
  WorkspaceSnapshot,
} from './types/ide';

function pickInitialFiles(snapshot: WorkspaceSnapshot): { primary: string; secondary: string } {
  const codeFiles = snapshot.files.filter((f) => /\.(ts|tsx|js|jsx)$/i.test(f.path));
  const primary =
    codeFiles.find((f) => /^(src\/|server\/)/i.test(f.path) && !/\.(test|spec)\./i.test(f.path))
      ?.path ??
    codeFiles[0]?.path ??
    snapshot.files[0]?.path ??
    '';

  const secondary =
    codeFiles.find((f) => f.path !== primary && /\.(test|spec)\./i.test(f.path))?.path ??
    codeFiles.find((f) => f.path !== primary)?.path ??
    primary;

  return { primary, secondary };
}

function diagKey(d: Pick<CodeDiagnostic, 'source' | 'code' | 'filePath' | 'line' | 'title' | 'message'>): string {
  return [d.source, d.code, d.filePath, d.line, d.title, d.message].join('|');
}

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') || '';
const apiUrl = (path: string) => `${API_BASE}${path}`;

async function safeReadJson<T>(resp: Response): Promise<T | null> {
  const text = await resp.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function inferLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'json':
      return 'json';
    case 'html':
      return 'html';
    case 'css':
    case 'scss':
      return 'css';
    case 'py':
      return 'python';
    case 'go':
      return 'go';
    case 'rs':
      return 'rust';
    case 'md':
      return 'markdown';
    case 'yml':
    case 'yaml':
      return 'yaml';
    default:
      return 'text';
  }
}

function withScanEvidence(result: DebugRunResponse): DebugRunResponse {
  return {
    ...result,
    scanEvidence: {
      source: 'real-debug-endpoint',
      coverage: {
        tsc: Boolean(result.tscResult?.ran),
        tests: Boolean(result.testResult?.ran),
        security: result.subagents?.some((s) => s.id === 'subagent-sec') ?? true,
        bug: result.subagents?.some((s) => s.id === 'subagent-bug') ?? true,
        ai: result.subagents?.some((s) => s.id === 'subagent-fix') ?? false,
      },
    },
    diagnostics: (result.diagnostics ?? []).map((d) => ({
      ...d,
      verificationStatus: d.fixed
        ? d.verified === false
          ? 'attempted'
          : 'verified'
        : (d.verificationStatus ?? 'open'),
      provenance:
        d.provenance ??
        `real:${d.source} ${d.filePath}:${d.line}${d.column ? `:${d.column}` : ''} [${d.code}]`,
      evidence: d.evidence ?? [
        d.originalLine ? `source: ${d.originalLine}` : `source: ${d.filePath}:${d.line}`,
        d.explanation,
      ].filter(Boolean),
    })),
  };
}

function reconcileAfterFixScan(
  before: CodeDiagnostic[],
  scan: DebugRunResponse,
  attemptedIds: Set<string>
): DebugRunResponse {
  const afterKeys = new Set((scan.diagnostics ?? []).map(diagKey));
  const mergedBefore = before.map((d) => {
    if (!attemptedIds.has(d.id)) return d;
    const stillPresent = afterKeys.has(diagKey(d));
    const status: DiagnosticVerificationStatus = stillPresent ? 'unfixable' : 'verified';
    return {
      ...d,
      fixed: !stillPresent,
      verified: !stillPresent,
      attemptedFix: true,
      verificationStatus: status,
      unfixableReason: stillPresent
        ? 'Real backend re-scan still reports this diagnostic after repair attempt.'
        : undefined,
      provenance: d.provenance ?? `real:${d.source} ${d.filePath}:${d.line} [${d.code}]`,
    };
  });

  const mergedByKey = new Map<string, CodeDiagnostic>();
  for (const d of mergedBefore) mergedByKey.set(diagKey(d), d);
  for (const d of scan.diagnostics ?? []) {
    const key = diagKey(d);
    const prev = mergedByKey.get(key);
    mergedByKey.set(key, {
      ...d,
      verificationStatus: prev?.attemptedFix
        ? 'unfixable'
        : (d.verificationStatus ?? (d.fixed ? 'verified' : 'open')),
      attemptedFix: prev?.attemptedFix ?? d.attemptedFix,
      unfixableReason: prev?.attemptedFix ? prev.unfixableReason : d.unfixableReason,
      provenance: d.provenance ?? `real:${d.source} ${d.filePath}:${d.line} [${d.code}]`,
    });
  }

  return withScanEvidence({
    ...scan,
    diagnostics: Array.from(mergedByKey.values()),
  });
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [primaryTabs, setPrimaryTabs] = useState<string[]>([]);
  const [primaryActiveFile, setPrimaryActiveFile] = useState<string>('');
  const [secondaryTabs, setSecondaryTabs] = useState<string[]>([]);
  const [secondaryActiveFile, setSecondaryActiveFile] = useState<string>('');
  const [isSplitOpen, setIsSplitOpen] = useState<boolean>(false);
  const [focusedPane, setFocusedPane] = useState<'primary' | 'secondary'>('primary');

  const [debugResult, setDebugResult] = useState<DebugRunResponse | null>(null);
  const [agentOutputLogs, setAgentOutputLogs] = useState<string[]>([]);
  const [terminalHistory, setTerminalHistory] = useState<
    Array<{ command: string; output: string; exitCode: number }>
  >([]);

  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isDebugging, setIsDebugging] = useState<boolean>(false);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [isRunningCommand, setIsRunningCommand] = useState<boolean>(false);
  const [ideError, setIdeError] = useState<string | null>(null);

  const activeWorkFileRef = useRef<string>('');
  const workspaceRef = useRef<WorkspaceSnapshot | null>(workspace);
  workspaceRef.current = workspace;
  const opInFlightRef = useRef({ scan: false });
  const sseLogBufferRef = useRef<string[]>([]);
  const sseLogFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushSseLogs = useCallback(() => {
    if (sseLogFlushTimerRef.current) {
      clearTimeout(sseLogFlushTimerRef.current);
      sseLogFlushTimerRef.current = null;
    }
    const pending = sseLogBufferRef.current;
    if (pending.length === 0) return;
    sseLogBufferRef.current = [];
    setAgentOutputLogs((prev) => [...prev.slice(-(220 - Math.min(pending.length, 220))), ...pending].slice(-220));
  }, []);

  const queueSseLog = useCallback((lines: string | string[]) => {
    const arr = Array.isArray(lines) ? lines : [lines];
    if (arr.length === 0) return;
    sseLogBufferRef.current.push(...arr);
    if (sseLogFlushTimerRef.current) return;
    sseLogFlushTimerRef.current = setTimeout(flushSseLogs, 60);
  }, [flushSseLogs]);

  const setActiveWorkFile = useCallback((filePath: string, force = false) => {
    if (!filePath) return;
    if (!force && activeWorkFileRef.current && activeWorkFileRef.current !== filePath) return;
    activeWorkFileRef.current = filePath;
    setFocusedPane('primary');
    setPrimaryActiveFile(filePath);
    setPrimaryTabs((prev) => (prev.includes(filePath) ? prev : [...prev.slice(-7), filePath]));
  }, []);

  const [editorReveal, setEditorReveal] = useState<{
    primary: { filePath: string; line: number; column: number; nonce: number } | null;
    secondary: { filePath: string; line: number; column: number; nonce: number } | null;
  }>({ primary: null, secondary: null });
  const revealNonceRef = useRef(0);

  const openFileInPane = useCallback(
    (
      filePath: string,
      pane: 'primary' | 'secondary' = 'primary',
      opts?: { line?: number; column?: number }
    ) => {
      if (!filePath) return;
      if (pane === 'secondary') {
        setIsSplitOpen(true);
        setSecondaryActiveFile(filePath);
        setSecondaryTabs((prev) => (prev.includes(filePath) ? prev : [...prev.slice(-6), filePath]));
      } else {
        setPrimaryActiveFile(filePath);
        setPrimaryTabs((prev) => (prev.includes(filePath) ? prev : [...prev.slice(-6), filePath]));
      }
      if (opts?.line) {
        revealNonceRef.current += 1;
        const target = {
          filePath,
          line: Math.max(1, opts.line),
          column: Math.max(1, opts.column ?? 1),
          nonce: revealNonceRef.current,
        };
        setEditorReveal((prev) => ({ ...prev, [pane]: target }));
      }
    },
    []
  );

  const closeTabInPane = useCallback(
    (filePath: string, pane: 'primary' | 'secondary') => {
      if (pane === 'secondary') {
        setSecondaryTabs((prev) => {
          const next = prev.filter((p) => p !== filePath);
          if (secondaryActiveFile === filePath) {
            setSecondaryActiveFile(next[next.length - 1] ?? '');
          }
          if (next.length === 0) setIsSplitOpen(false);
          return next;
        });
      } else {
        setPrimaryTabs((prev) => {
          const next = prev.filter((p) => p !== filePath);
          if (primaryActiveFile === filePath) {
            setPrimaryActiveFile(next[next.length - 1] ?? '');
          }
          return next;
        });
      }
    },
    [primaryActiveFile, secondaryActiveFile]
  );

  const routeAgentFileToPane = useCallback(
    (filePath: string, force = false) => {
      if (!filePath) return;
      setActiveWorkFile(filePath, force);
    },
    [setActiveWorkFile]
  );

  const logScanEvidence = useCallback((data: DebugRunResponse) => {
    const lines: string[] = [];
    if (data.terminalLines?.length) lines.push(...data.terminalLines);
    lines.push(
      `[scan] real diagnostics: tsc=${data.tscResult.errorCount} errors (${data.tscResult.ran ? 'ran' : 'skipped'}), tests=${data.testResult.failed} failed/${data.testResult.passed} passed (${data.testResult.ran ? data.testResult.command : 'skipped'}), total=${data.diagnostics.length}`
    );
    for (const sub of data.subagents ?? []) {
      lines.push(`[${sub.name}] ${sub.summary} (${sub.findingsCount} findings, ${sub.elapsedMs}ms)`);
    }
    flushSseLogs();
    setAgentOutputLogs((prev) => [...prev.slice(-(220 - Math.min(lines.length, 220))), ...lines].slice(-220));
  }, [flushSseLogs]);

  const runScanOnWorkspace = useCallback(
    async (ws: WorkspaceSnapshot): Promise<DebugRunResponse | null> => {
      if (opInFlightRef.current.scan) return null;
      opInFlightRef.current.scan = true;
      setIsDebugging(true);
      setIdeError(null);
      const firstFile = ws.files[0]?.path ?? '';
      if (firstFile) {
        activeWorkFileRef.current = firstFile;
        routeAgentFileToPane(firstFile, true);
      }
      setAgentOutputLogs((prev) => [
        ...prev.slice(-180),
        `$ real-debug-scan tsc --noEmit && tsx --test && security-audit && bug-audit (${ws.repoName})`,
      ]);
      try {
        const resp = await fetch(apiUrl(`/api/repo/${ws.workspaceId}/debug`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
        const data = await safeReadJson<DebugRunResponse & { error?: string }>(resp);
        if (!resp.ok || !data) throw new Error(data?.error || 'Scan failed.');
        const enriched = withScanEvidence(data);
        setDebugResult(enriched);
        setWorkspace((prev) =>
          prev && enriched.fileStatuses ? { ...prev, fileStatuses: enriched.fileStatuses } : prev
        );
        logScanEvidence(enriched);
        const focusDiag = enriched.diagnostics.find((d) => !d.fixed) ?? enriched.diagnostics[0];
        if (focusDiag?.filePath) routeAgentFileToPane(focusDiag.filePath, true);
        return enriched;
      } catch (err) {
        setIdeError(err instanceof Error ? err.message : 'Scan failed.');
        return null;
      } finally {
        opInFlightRef.current.scan = false;
        setIsDebugging(false);
      }
    },
    [logScanEvidence, routeAgentFileToPane]
  );

  const handleImportWorkspaceSnapshot = useCallback(
    async (
      payload: {
        source: 'github' | 'custom';
        repoUrl?: string;
        name?: string;
        files?: Array<{ path: string; content: string }>;
      },
      autoScan = true
    ) => {
      setIsImporting(true);
      setIdeError(null);
      setTerminalHistory([]);
      activeWorkFileRef.current = '';
      try {
        const resp = await fetch(apiUrl('/api/repo/import'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const parsed = await safeReadJson<WorkspaceSnapshot & { error?: string }>(resp);
        if (!resp.ok || !parsed || parsed.error) {
          throw new Error(parsed?.error || 'Import failed.');
        }
        const data = parsed as WorkspaceSnapshot;
        const { primary, secondary } = pickInitialFiles(data);
        setWorkspace(data);
        setDebugResult(null);
        setAgentOutputLogs([
          `Imported ${data.repoName} (${data.files.length} files) from ${data.sourceType}. Ready to scan real diagnostics.`,
        ]);
        setPrimaryTabs(primary ? [primary] : []);
        setPrimaryActiveFile(primary);
        setSecondaryTabs(secondary && secondary !== primary ? [secondary] : primary ? [primary] : []);
        setSecondaryActiveFile(secondary || primary);
        setIsSplitOpen(false);
        if (autoScan) await runScanOnWorkspace(data);
      } catch (err) {
        setIdeError(err instanceof Error ? err.message : 'Repository import failed.');
      } finally {
        setIsImporting(false);
      }
    },
    [runScanOnWorkspace]
  );

  const handleCreateFile = useCallback(
    async (filePath: string) => {
      if (!workspace) return;
      setIsApplying(true);
      setIdeError(null);
      try {
        const resp = await fetch(apiUrl(`/api/repo/${workspace.workspaceId}/create-file`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filePath, content: `// ${filePath}\n` }),
        });
        const data = await safeReadJson<{
          filePath: string;
          files: RepoFileNode[];
          fileContents: Record<string, string>;
          gitDiff: string;
          fileStatuses: Record<string, GitFileStatus>;
          error?: string;
        }>(resp);
        if (!resp.ok || !data) throw new Error(data?.error || 'Backend unavailable (showcase/static deploy cannot create files).');
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                files: data.files,
                fileContents: data.fileContents,
                fileStatuses: data.fileStatuses,
              }
            : prev
        );
        setDebugResult((prev) =>
          prev ? { ...prev, gitDiff: data.gitDiff, fileStatuses: data.fileStatuses } : prev
        );
        openFileInPane(data.filePath, focusedPane);
      } catch (err) {
        setIdeError(err instanceof Error ? err.message : 'File creation failed.');
      } finally {
        setIsApplying(false);
      }
    },
    [focusedPane, openFileInPane, workspace]
  );

  const handleRunTerminalCommand = useCallback(
    async (command: string) => {
      if (!workspace) return;
      setIsRunningCommand(true);
      try {
        const cmd = command.trim();
        let output = '';
        let exitCode = 0;
        const files = workspace.files.map((f) => f.path).sort().join('\n');
        if (cmd === 'ls' || cmd === 'dir') output = files || '(empty)';
        else if (cmd === 'help') output = 'Available: help, ls, git status, git diff, tsc --noEmit, tsx --test, node --test, cat <file>';
        else if (cmd === 'git status') {
          const changed = Object.keys(workspace.fileStatuses ?? {});
          output = changed.length ? `On branch main\nChanges:\n${changed.map(p=>` M ${p}`).join('\n')}` : 'On branch main\nnothing to commit, working tree clean';
        } else if (cmd === 'git diff') {
          output = debugResult?.gitDiff || '(no changes)';
        } else if (cmd === 'tsc --noEmit') {
          const errs = (debugResult?.diagnostics ?? []).filter(d=>!d.fixed && d.severity==='error');
          output = errs.length ? errs.map(d=>`${d.filePath}:${d.line}:${d.column} - error ${d.code}: ${d.message}`).join('\n') : 'No TypeScript errors. Run Scan first.';
          exitCode = errs.length ? 1 : 0;
        } else if (cmd === 'tsx --test' || cmd === 'node --test') {
          output = debugResult?.testResult?.output || 'No tests executed. Run Scan first.';
        } else if (cmd.startsWith('cat ')) {
          const p = cmd.slice(4).trim();
          output = workspace.fileContents[p] ?? `cat: ${p}: No such file`;
          if (!workspace.fileContents[p]) exitCode = 1;
        } else {
          output = 'Command not available. Arbitrary shell commands are disabled. Type help for the allowed read-only commands.';
          exitCode = 1;
        }
        setTerminalHistory((prev) => [...prev.slice(-30), { command, output, exitCode }]);
        setAgentOutputLogs((prev) => [...prev.slice(-180), `$ ${command}`, ...(output ? output.split('\n').slice(0, 12) : ['(no output)'])]);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Terminal error';
        setTerminalHistory((prev) => [...prev, { command, output: message, exitCode: 1 }]);
      } finally {
        setIsRunningCommand(false);
      }
    },
    [debugResult, workspace]
  );

  const applyWorkspacePatch = useCallback(
    async (opts: {
      diagnosticId?: string;
      applyAll?: boolean;
      manualEdit?: { filePath: string; content: string };
    }) => {
      if (!workspace) return;
      const beforeDiagnostics = debugResult?.diagnostics ?? [];
      const targetIds = opts.applyAll
        ? new Set(beforeDiagnostics.filter((d) => !d.fixed && (d.suggestedLinePatch || d.suggestedFilePatch)).map((d) => d.id))
        : opts.diagnosticId
          ? new Set([opts.diagnosticId])
          : new Set<string>();

      if (opts.manualEdit?.filePath) routeAgentFileToPane(opts.manualEdit.filePath, true);
      if (opts.diagnosticId) {
        const target = beforeDiagnostics.find((d) => d.id === opts.diagnosticId);
        if (target?.filePath) routeAgentFileToPane(target.filePath, true);
      }

      setIsApplying(true);
      setIdeError(null);
      setAgentOutputLogs((prev) => [
        ...prev.slice(-180),
        opts.manualEdit
          ? `[apply-fix] writing ${opts.manualEdit.filePath}`
          : `[apply-fix] repair attempt (${opts.applyAll ? 'all fixable diagnostics' : opts.diagnosticId ?? 'single'})`,
      ]);

      try {
        const resp = await fetch(apiUrl(`/api/repo/${workspace.workspaceId}/apply-fix`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ diagnostics: beforeDiagnostics, ...opts }),
        });
        const data = await safeReadJson<ApplyFixResponse & { error?: string }>(resp);
        if (!resp.ok || !data) throw new Error(data?.error || 'Fix request failed.');

        const mergedWs: WorkspaceSnapshot = {
          ...workspace,
          fileContents: { ...workspace.fileContents, ...data.updatedFiles },
          fileStatuses: data.fileStatuses ?? workspace.fileStatuses,
        };
        setWorkspace(mergedWs);

        if (Array.isArray(data.diagnostics)) {
          const serverScan = withScanEvidence({
            workspaceId: workspace.workspaceId,
            diagnostics: data.diagnostics,
            subagents: debugResult?.subagents ?? [],
            tscResult: debugResult?.tscResult ?? { ran: false, filesChecked: 0, errorCount: 0, warningCount: 0, durationMs: 0, output: '' },
            testResult: debugResult?.testResult ?? { ran: false, command: 'none', exitCode: 0, durationMs: 0, passed: 0, failed: 0, skipped: 0, output: '' },
            terminalLines: debugResult?.terminalLines ?? [],
            gitDiff: data.gitDiff ?? debugResult?.gitDiff ?? '',
            fileStatuses: data.fileStatuses ?? mergedWs.fileStatuses,
            totalElapsedMs: debugResult?.totalElapsedMs ?? 0,
          });
          const reconciled = reconcileAfterFixScan(beforeDiagnostics, serverScan, targetIds);
          setDebugResult(reconciled);
          const remaining = reconciled.diagnostics.filter((d) => !d.fixed).length;
          const verified = reconciled.diagnostics.filter((d) => d.verificationStatus === 'verified').length;
          const unfixable = reconciled.diagnostics.filter((d) => d.verificationStatus === 'unfixable').length;
          setAgentOutputLogs((prev) => [
            ...prev.slice(-180),
            `[apply-fix] ${data.verification ?? 'verified'}: applied=${data.appliedCount}, verified=${verified}, unfixable=${unfixable}, remaining=${remaining}${data.regression ? ` (${data.regression})` : ''}`,
          ]);
        } else {
          const verifiedScan = await runScanOnWorkspace(mergedWs);
          if (verifiedScan) {
            const reconciled = reconcileAfterFixScan(beforeDiagnostics, verifiedScan, targetIds);
            setDebugResult(reconciled);
          } else {
            setDebugResult((prev) => (prev ? { ...prev, gitDiff: data.gitDiff } : prev));
          }
        }
      } catch (err) {
        setIdeError(err instanceof Error ? err.message : 'Patch write failed.');
      } finally {
        setIsApplying(false);
      }
    },
    [debugResult, routeAgentFileToPane, runScanOnWorkspace, workspace]
  );

  const handleResetGit = useCallback(async () => {
    if (!workspace) return;
    setIsApplying(true);
    try {
      const resp = await fetch(apiUrl(`/api/repo/${workspace.workspaceId}/reset`), { method: 'POST' });
      const data = await safeReadJson<{
        files: WorkspaceSnapshot['files'];
        fileContents: Record<string, string>;
        gitDiff: string;
        fileStatuses: Record<string, GitFileStatus>;
        error?: string;
      }>(resp);
      if (!resp.ok || !data) throw new Error(data?.error || 'Backend unavailable (showcase/static deploy cannot reset).');
      const nextWs: WorkspaceSnapshot = {
        ...workspace,
        files: data.files,
        fileContents: data.fileContents,
        fileStatuses: {},
      };
      const { primary, secondary } = pickInitialFiles(nextWs);
      activeWorkFileRef.current = '';
      setWorkspace(nextWs);
      setPrimaryTabs(primary ? [primary] : []);
      setPrimaryActiveFile(primary);
      setSecondaryTabs(secondary ? [secondary] : []);
      setSecondaryActiveFile(secondary);
      setAgentOutputLogs(['Git working tree reset to clean baseline.']);
      await runScanOnWorkspace(nextWs);
    } catch (err) {
      setIdeError(err instanceof Error ? err.message : 'Git reset failed.');
    } finally {
      setIsApplying(false);
    }
  }, [runScanOnWorkspace, workspace]);

  return (
    <IdeDebuggerView
      workspace={workspace}
      debugResult={debugResult}
      agentOutputLogs={agentOutputLogs}
      terminalHistory={terminalHistory}
      isImporting={isImporting}
      isDebugging={isDebugging}
      isApplying={isApplying}
      isRunningCommand={isRunningCommand}
      errorMsg={ideError}
      primaryTabs={primaryTabs}
      primaryActiveFile={primaryActiveFile}
      secondaryTabs={secondaryTabs}
      secondaryActiveFile={secondaryActiveFile}
      isSplitOpen={isSplitOpen}
      focusedPane={focusedPane}
      primaryReveal={editorReveal.primary}
      secondaryReveal={editorReveal.secondary}
      onFocusPane={setFocusedPane}
      onSelectFile={(fp, pane, opts) => openFileInPane(fp, pane ?? focusedPane, opts)}
      onCloseTab={closeTabInPane}
      onToggleSplit={() => {
        setIsSplitOpen((prev) => {
          const next = !prev;
          if (next && !secondaryActiveFile && primaryActiveFile) {
            setSecondaryActiveFile(primaryActiveFile);
            setSecondaryTabs([primaryActiveFile]);
          }
          return next;
        });
      }}
      onCloseSecondaryPane={() => {
        setIsSplitOpen(false);
        setFocusedPane('primary');
      }}
      onImportGitHub={(repoUrl) =>
        void handleImportWorkspaceSnapshot({ source: 'github', repoUrl }, true)
      }
      onImportCustomFiles={(name, files) =>
        void handleImportWorkspaceSnapshot({ source: 'custom', name, files }, true)
      }
      onCreateFile={(fp) => void handleCreateFile(fp)}
      onRunScanOnly={() => {
        if (workspace) void runScanOnWorkspace(workspace);
      }}
      onRunTerminalCommand={(cmd) => void handleRunTerminalCommand(cmd)}
      onApplySingleFix={(diagnosticId) => void applyWorkspacePatch({ diagnosticId })}
      onApplyAllFixes={() => void applyWorkspacePatch({ applyAll: true })}
      onSaveManualEdit={(filePath, content) =>
        void applyWorkspacePatch({ manualEdit: { filePath, content } })
      }
      onResetGit={() => void handleResetGit()}
    />
  );
}
