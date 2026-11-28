# RedTeamArenaSwarm

An evidence-first debugging workbench. Import a repository, run real checks, apply one patch at a time, and see the verified result. Fixes are reported from a post-change re-scan, not assumed.

## What it does

- Import a GitHub repository (`owner/repo` or URL) or upload files into an isolated workspace under `/tmp/swarm-workspaces`.
- Scan with `tsc`, `node --check`, project test scripts, and heuristic analyzers. Each finding records the tool, command, file, line, and raw output. Verified tool failures are separate from heuristic findings.
- Apply a single suggested patch, all suggested patches, or a manual edit. The server re-scans after each write and keeps or reverts based on the result.
- Inspect git diff, file status, and a read-only terminal (`help`, `ls`, `git status`, `git diff`, `tsc --noEmit`, `tsx --test`, `node --test`, `cat <file>`).
- Reset the workspace to its clean baseline.
- Three small activity markers follow the actual file and line of the running TypeScript check, test discovery, or repair. They hide when their file is not open; they do not wander or simulate typing.

It does not run an autonomous fixer, generate features from prompts, or accept shell commands from the browser. Those were removed. See `REBUILD.md` for the reasoning.

## Stack

React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons. Express with `tsx` for the server. Checks use `tsc`, `node --check`, `node:test`, project test scripts, and git. AI suggestions are optional via `GEMINI_API_KEY`.

## Structure

```text
server.ts                 API routes, CORS, auth, static serving
server/
  auth.ts                 bearer-token and origin checks
  errors.ts               stable client error codes
  repoManager.ts          import, workspace files, git, snapshots
  sandbox.ts              fixed command specs with allowlisted child env
  secrets.ts              secret-file filter for snapshots
  subagentRunner.ts       real diagnostics and test discovery
  workspace.ts            expiry and concurrency limits
  codebaseContext.ts      repo convention helpers
src/
  App.tsx                 client orchestration
  components/             IDE shell, editor, explorer, file icons
  engine/                 analyzers, scanner, file tree
  types/ide.ts            shared contracts
REBUILD.md                redesign plan and security rationale
```

## Setup

Node 22+ and git are required.

```bash
npm install
npm run dev        # http://127.0.0.1:3000
```

The server binds to `127.0.0.1` by default. To expose it, set `HOST=0.0.0.0` and configure `AUTH_TOKEN` plus TLS at a reverse proxy.

### Environment

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | no | Server port, default `3000` |
| `HOST` | no | Bind address, default `127.0.0.1` |
| `AUTH_TOKEN` | no | When set, API requests need `Authorization: Bearer <token>` (`/api/health` stays public) |
| `CORS_ORIGINS` | no | Comma-separated exact origins; localhost is allowed by default |
| `APP_URL` | no | Additional exact origin for callbacks |
| `GEMINI_API_KEY` | no | Enables AI-assisted analysis; absent key means deterministic checks only |
| `NODE_ENV` | no | `production` serves `dist/` |
| `DISABLE_HMR` | no | `true` disables Vite HMR in dev |

The key stays in the server process. Child processes never inherit it.

## API

- `GET /api/health`
- `POST /api/repo/import` — `source: 'github' | 'custom'`
- `POST /api/repo/:workspaceId/debug`
- `POST /api/repo/:workspaceId/create-file`
- `POST /api/repo/:workspaceId/apply-fix`
- `POST /api/repo/:workspaceId/reset`

Errors return `{ error, code, correlationId }`. Details go to server logs under the correlation id.

## Security model

- Localhost by default. Remote access requires a token, TLS, and exact origin entries. No wildcard CORS.
- Child processes get an allowlisted environment and fixed argument arrays. No shell, no user-supplied commands, no install scripts.
- Snapshots exclude `.env*`, key and certificate files, credential files, and secret directories.
- Workspaces expire after 30 minutes and the server keeps at most 8 active workspaces.
- Every file write goes through one safe-path helper. Reset is explicit and scoped to a workspace.
- This is a single-operator tool. Add authentication and access control before exposing it publicly.

## Build and checks

```bash
npm run lint     # tsc --noEmit
npm test         # node:test via tsx
npm run build    # vite build
npm start        # NODE_ENV=production tsx server.ts
```

## Deployment

Render is the supported host for full functionality (`render.yaml`, health check `/api/health`). A static host can serve the built UI shell but cannot clone repos, run checks, or write files. Use a persistent Node host with git and network access.

## Limitations

Detection depends on the target project's toolchain and installed dependencies. Heuristic findings are advisory and never auto-applied. Import snapshots are capped by file count and size. Workspaces are ephemeral and disappear on restart.
