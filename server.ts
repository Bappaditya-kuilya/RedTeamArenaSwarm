import 'dotenv/config';
import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeWorkspaceGitDiff,
  getWorkspaceFileStatuses,
  getWorkspaceMeta,
  importCustomFilesWorkspace,
  importGitHubWorkspace,
  readAllTextFiles,
  revertWorkspaceChanges,
  writeWorkspaceFile,
} from './server/repoManager';
import { runParallelDebugSwarm } from './server/subagentRunner';
import { applyPatchAtomically } from './server/patch';
import { emitProgress, subscribe } from './server/progress';
import { isAuthorized, isOriginAllowed } from './server/auth';
import { publicError } from './server/errors';
import type { CodeDiagnostic } from './src/types/ide';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const AI_ENABLED = Boolean(
  process.env.GEMINI_API_KEY && !/^(MY_GEMINI_API_KEY|placeholder)$/i.test(process.env.GEMINI_API_KEY)
);

app.use(express.json({ limit: '2mb' }));

const allowedOrigins = new Set(
  [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    process.env.APP_URL,
    ...(process.env.CORS_ORIGINS || '').split(','),
  ]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s))
);

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && isOriginAllowed(origin, allowedOrigins)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

app.use('/api', (req, res, next) => {
  if (req.path === '/health') return next();
  if (!isAuthorized(req.headers.authorization, process.env.AUTH_TOKEN)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/repo/:workspaceId/progress', (req, res) => {
  const meta = getWorkspaceMeta(req.params.workspaceId);
  if (!meta) {
    return res.status(404).json({ error: 'Workspace session not found.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const unsubscribe = subscribe(meta.workspaceId, (event) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  });
  res.on('close', unsubscribe);
});

app.post('/api/repo/import', async (req, res) => {
  try {
    const { source, repoUrl, name, files } = req.body as {
      source?: 'github' | 'custom';
      repoUrl?: string;
      name?: string;
      files?: Array<{ path: string; content: string }>;
    };

    if (source === 'custom' && Array.isArray(files) && files.length > 0) {
      const snapshot = await importCustomFilesWorkspace(name || 'custom/project', files);
      return res.json(snapshot);
    }

    if (!repoUrl || typeof repoUrl !== 'string') {
      return res.status(400).json({ error: 'Provide a GitHub URL or owner/repo slug.' });
    }

    const snapshot = await importGitHubWorkspace(repoUrl);
    return res.json(snapshot);
  } catch (err) {
    return res.status(400).json(publicError(err, 'Failed to import repository.', 'IMPORT_FAILED'));
  }
});

app.post('/api/repo/:workspaceId/debug', async (req, res) => {
  try {
    const meta = getWorkspaceMeta(req.params.workspaceId);
    if (!meta) {
      return res.status(404).json({ error: 'Workspace session expired or not found. Re-import the repository.' });
    }
    const { fileContents } = await readAllTextFiles(meta.dir);
    const result = await runParallelDebugSwarm(meta.dir, fileContents, AI_ENABLED);
    const [gitDiff, fileStatuses] = await Promise.all([
      computeWorkspaceGitDiff(meta.dir),
      getWorkspaceFileStatuses(meta.dir),
    ]);
    return res.json({
      workspaceId: meta.workspaceId,
      ...result,
      gitDiff,
      fileStatuses,
    });
  } catch (err) {
    return res.status(500).json(publicError(err, 'Debug run failed.', 'DEBUG_FAILED'));
  }
});

app.post('/api/repo/:workspaceId/create-file', async (req, res) => {
  try {
    const meta = getWorkspaceMeta(req.params.workspaceId);
    if (!meta) {
      return res.status(404).json({ error: 'Workspace session not found.' });
    }
    const { filePath, content = '' } = req.body as { filePath?: string; content?: string };
    if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
      return res.status(400).json({ error: 'Provide a valid relative file path.' });
    }
    const cleanPath = filePath.trim().replace(/^\/+/, '');
    await writeWorkspaceFile(meta.dir, cleanPath, content);
    const [{ files, fileContents }, gitDiff, fileStatuses] = await Promise.all([
      readAllTextFiles(meta.dir),
      computeWorkspaceGitDiff(meta.dir),
      getWorkspaceFileStatuses(meta.dir),
    ]);
    return res.json({
      workspaceId: meta.workspaceId,
      filePath: cleanPath,
      files,
      fileContents,
      gitDiff,
      fileStatuses,
    });
  } catch (err) {
    return res.status(400).json(publicError(err, 'Failed to create file.', 'CREATE_FILE_FAILED'));
  }
});

app.post('/api/repo/:workspaceId/apply-fix', async (req, res) => {
  try {
    const meta = getWorkspaceMeta(req.params.workspaceId);
    if (!meta) {
      return res.status(404).json({ error: 'Workspace session not found.' });
    }

    const {
      diagnostics = [],
      diagnosticId,
      applyAll = false,
      manualEdit,
    } = req.body as {
      diagnostics?: CodeDiagnostic[];
      diagnosticId?: string;
      applyAll?: boolean;
      manualEdit?: { filePath: string; content: string };
    };

    const before = await readAllTextFiles(meta.dir);
    const focus = diagnostics.find((d) => d.id === diagnosticId) ?? diagnostics.find((d) => !d.fixed) ?? diagnostics[0];
    if (focus) {
      emitProgress(meta.workspaceId, {
        type: 'progress',
        agentId: 'fixer',
        agentName: 'Repair',
        color: '#e2c08d',
        phase: 'patching',
        filePath: focus.filePath,
        line: focus.line,
        detail: focus.code,
      });
    }

    const result = await applyPatchAtomically({
      fileContents: before.fileContents,
      beforeDiagnostics: diagnostics,
      diagnose: async (contents) =>
        (await runParallelDebugSwarm(meta.dir, contents, AI_ENABLED)).diagnostics,
      diagnosticId,
      applyAll,
      manualEdit,
    });

    for (const [filePath, content] of Object.entries(result.updatedFiles)) {
      await writeWorkspaceFile(meta.dir, filePath, content);
    }
    for (const [filePath, content] of Object.entries(result.restoredFiles)) {
      await writeWorkspaceFile(meta.dir, filePath, content);
    }

    const [gitDiff, fileStatuses] = await Promise.all([
      computeWorkspaceGitDiff(meta.dir),
      getWorkspaceFileStatuses(meta.dir),
    ]);

    if (focus) {
      emitProgress(meta.workspaceId, {
        type: 'progress',
        agentId: 'fixer',
        agentName: 'Repair',
        color: '#e2c08d',
        phase: result.verification === 'reverted' ? 'done' : 'verifying',
        filePath: focus.filePath,
        line: focus.line,
        detail: result.verification,
      });
    }

    console.log(
      `[apply-fix] workspace=${meta.workspaceId} applied=${result.appliedCount} verification=${result.verification} regression=${result.regression ?? 'none'} remaining=${result.diagnostics.length}`
    );

    return res.json({
      workspaceId: meta.workspaceId,
      appliedCount: result.appliedCount,
      updatedFiles: result.updatedFiles,
      verification: result.verification,
      regression: result.regression,
      gitDiff,
      fileStatuses,
      diagnostics: result.diagnostics,
    });
  } catch (err) {
    return res.status(500).json(publicError(err, 'Failed to apply fix.', 'APPLY_FAILED'));
  }
});

app.post('/api/repo/:workspaceId/reset', async (req, res) => {
  try {
    const meta = getWorkspaceMeta(req.params.workspaceId);
    if (!meta) {
      return res.status(404).json({ error: 'Workspace session not found.' });
    }
    await revertWorkspaceChanges(meta.dir);
    const { files, fileContents } = await readAllTextFiles(meta.dir);
    return res.json({
      workspaceId: meta.workspaceId,
      files,
      fileContents,
      gitDiff: '',
      fileStatuses: {},
    });
  } catch (err) {
    return res.status(500).json(publicError(err, 'Failed to reset workspace.', 'RESET_FAILED'));
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = createHttpServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : undefined,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    // Express 4-compatible SPA fallback (exclude /api)
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`Swarm Code IDE running at http://${HOST}:${PORT}`);
  });
}

startServer();
