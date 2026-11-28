export type Severity = 'critical' | 'high' | 'medium' | 'low';

export type DiagnosticSource = 'typescript' | 'security' | 'bug' | 'test' | 'ai';

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export type DiagnosticVerificationStatus =
  | 'open'
  | 'attempted'
  | 'verified'
  | 'reverted'
  | 'unfixable';

export type GitFileStatus = 'M' | 'A';

export interface RepoFileNode {
  path: string;
  name: string;
  language: string;
  size: number;
  lineCount: number;
  diagnosticCount: number;
}

export interface IdeSubagent {
  id: string;
  name: string;
  specialty: string;
  color: string;
  status: 'idle' | 'running' | 'done' | 'error';
  elapsedMs: number;
  findingsCount: number;
  summary: string;
}

export interface CodeDiagnostic {
  id: string;
  source: DiagnosticSource;
  severity: DiagnosticSeverity;
  code: string;
  filePath: string;
  line: number;
  column: number;
  endLine?: number;
  title: string;
  message: string;
  agentId: string;
  agentName: string;
  agentColor: string;
  originalLine?: string;
  suggestedLinePatch?: string;
  suggestedFilePatch?: string;
  explanation: string;
  fixed: boolean;
  fixedByAgentId?: string;
  verified?: boolean;
  verificationStatus?: DiagnosticVerificationStatus;
  attemptedFix?: boolean;
  unfixableReason?: string;
  provenance?: string;
  evidence?: string[];
}

export interface TestRunResult {
  ran: boolean;
  command: string;
  exitCode: number;
  durationMs: number;
  passed: number;
  failed: number;
  skipped: number;
  output: string;
}

export interface TscRunResult {
  ran: boolean;
  filesChecked: number;
  errorCount: number;
  warningCount: number;
  durationMs: number;
  output: string;
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  repoName: string;
  repoUrl: string;
  sourceType: 'github' | 'custom';
  branch: string;
  files: RepoFileNode[];
  fileContents: Record<string, string>;
  fileStatuses?: Record<string, GitFileStatus>;
}

export interface DebugRunResponse {
  workspaceId: string;
  subagents: IdeSubagent[];
  diagnostics: CodeDiagnostic[];
  tscResult: TscRunResult;
  testResult: TestRunResult;
  terminalLines: string[];
  gitDiff: string;
  fileStatuses?: Record<string, GitFileStatus>;
  totalElapsedMs: number;
  scanEvidence?: {
    source: 'real-debug-endpoint';
    coverage: {
      tsc: boolean;
      tests: boolean;
      security: boolean;
      bug: boolean;
      ai: boolean;
    };
  };
}

export interface ProgressEvent {
  type: 'progress';
  agentId: string;
  agentName: string;
  color: string;
  phase: 'scanning' | 'patching' | 'verifying' | 'done';
  filePath: string;
  line: number;
  column?: number;
  detail?: string;
}

export interface ApplyFixResponse {
  workspaceId: string;
  appliedCount: number;
  updatedFiles: Record<string, string>;
  gitDiff: string;
  fileStatuses?: Record<string, GitFileStatus>;
  diagnostics: CodeDiagnostic[];
  verification?: 'verified' | 'reverted' | 'server-scan-required' | 'attempted' | 'unfixable';
  regression?: string | null;
}

