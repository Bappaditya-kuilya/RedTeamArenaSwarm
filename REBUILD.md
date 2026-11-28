# Rebuild plan: Swarm IDE

## Verdict

Redesign. Keep the IDE shell and the rule that a fix is not called fixed until it is re-checked. Delete the swarm theater and every path that lets untrusted code run with the server's secrets.

The headline feature today is a ten-cursor animation over one file (`src/components/SwarmCursorsOverlay.tsx`, 612 lines). The real work is diagnostics and patch verification. Those two ideas are good and buried under animation, an unauthenticated remote code execution chain, and 6,890 lines spread across files too large to review. I am rebuilding around one loop: import, diagnose, patch, verify, revert.

## What I remove

- **The swarm animation.** `SwarmCursorsOverlay.tsx` (612 lines), `src/engine/swarmProfiles.ts`, the `agentCount` and `speed` knobs (`server.ts:28-30`, `:154`, `:205`), and the cursor pacing in `server/swarmFixer.ts:326-330`. It consumes UI state and hides real progress. No developer keeps a tool because of moving dots.
- **The composer.** `server/swarmComposer.ts` (639 lines) and `src/components/ComposerPanel.tsx` (370 lines). It takes a user prompt, feeds repo code to a model, then writes model-produced file paths with only a `!includes('..')` check (`swarmComposer.ts:223-234`) and runs the result. That is prompt injection into a file write. Delete the feature, not the check.
- **The autonomous fix stream.** `server/swarmFixer.ts` (749 lines). It calls Gemini once per unpatchable diagnostic inside nested loops (`:507-510`) and runs targeted tests with the full process environment (`:272-277`). Replace it with one deterministic apply-and-verify function.
- **User-supplied terminal commands.** `POST /run-command` (`server.ts:280-296`) and `runSafeWorkspaceCommand` (`repoManager.ts:884-1046`). Any allowlist of command strings becomes a target. Diagnostics need fixed specs, not a command box.
- **The `workspace` and `demo` import sources.** `server.ts:91-99` and `repoManager.ts:552-564`. `workspace` copies this app's own `src` and `server` into an exported workspace, which discloses server source to an anonymous caller. `demo` exists to make screenshots.
- **Caller-controlled AI flags.** `useAi` on debug, swarm-fix, composer, and apply-fix (`server.ts:124`, `:149`, `:199`, `:310`). Policy belongs in server config, not the POST body.
- **Secret inheritance in child processes.** `env: { ...process.env }` at `repoManager.ts:366`, `:924`, `subagentRunner.ts:438`, `:498`, and `swarmFixer.ts:276`. `GEMINI_API_KEY` ends up inside an imported repo's test script. This is the worst line class in the codebase.
- **Secret-bearing snapshot files.** `.env` is a scanned text extension (`repoManager.ts:66`) and `readAllTextFiles` ships all file contents to the browser (`repoManager.ts:275-287`, `server.ts:131-136`). Deny `.env*`, `*.pem`, `*.key`, and credential files before a file reaches a client or a prompt.
- **Wildcard CORS.** `/\.vercel\.app$/i` (`server.ts:59`) lets any Vercel subdomain drive every endpoint. Combined with zero auth on all state-changing routes (`server.ts:78-401`) and automatic execution of an imported repo's test scripts (`subagentRunner.ts:426-439`, `:487-499`), that is a remotely exploitable chain.
- **Raw error echo.** `err.message` returned at `server.ts:113-115`, `:137-140`, `:275-277`, `:293-295`, `:376-379`, `:398-400`, `:183-184`, `:239-240`, plus absolute workspace paths in `repoManager.ts:228`, `:230`, `:785`. Clients get a code and a correlation id. Details stay in server logs.
- **The 1,773-line `App.tsx` and 1,316-line `IdeDebuggerView.tsx`.** Not features. Review failures.

## What I keep

- `execFile` with argument arrays and no shell (`repoManager.ts:1`, `:491`, `:808`, `:920`; `subagentRunner.ts:207`, `:434`). This is why there is no shell injection today. Do not regress it.
- `resolveSafeFilePath` (`repoManager.ts:767-788`): blocks `..`, absolute paths, null bytes, and prefix escape. One canonical helper, reused everywhere.
- Verification before claiming a fix. `server.ts:355-366` recomputes diagnostics after applying and reports remaining errors. Best idea in the repo. Strengthen it.
- Provenance split between verified tool failures and heuristic analyzers (README:24-26). A heuristic never becomes a verified fact.
- SSE as the transport for a long scan, with one bounded stream and a client that can cancel.
- Git as the source of truth for diff and reset.
- React text nodes for highlighting (`src/utils/vscodeHighlight.tsx:63-118`). No `dangerouslySetInnerHTML`.

## What I build from scratch

### New shape

```text
server/
  index.ts        # express app, static files, startup
  auth.ts         # localhost default, optional bearer token
  workspace.ts    # lifecycle, TTL, snapshot filter, safe paths
  sandbox.ts      # runTrusted(spec): fixed args, sanitized env, caps
  diagnose.ts     # one deterministic scanner -> Diagnostic[]
  patch.ts        # apply -> re-diagnose -> keep or revert
  routes.ts       # six endpoints, stable error codes
src/
  App.tsx         # under 300 lines: shell and state
  components/
    FindingsList.tsx
    SourceView.tsx
    DiffView.tsx
    RunLog.tsx
  lib/
    api.ts        # SSE with AbortController
    types.ts
```

No `swarmFixer.ts`, no `swarmComposer.ts`, no `subagentRunner.ts` as it stands, no cursors overlay.

### The core loop

1. `import` clones into a workspace with a TTL. The snapshot filter drops secret files. File count and total bytes are capped.
2. `scan` runs fixed specs through `runTrusted`: `tsc --noEmit`, `node --check` per JS file, and the project test script only if the operator enabled it. Every finding carries the exact command and raw output.
3. `apply` writes one patch through `resolveSafeFilePath`, then re-runs `diagnose` on the same workspace. Keep the patch only when the target diagnostic is gone and no new verified error appeared. Otherwise revert the touched paths from git and report `reverted`.
4. `diff` returns git diff and status. `reset` is explicit and scoped to the workspace.

Heuristic findings are advisory. They are never auto-applied. A patch is justified by a verified diagnostic only.

### Contracts

```ts
type Diagnostic = {
  id: string;
  kind: 'verified' | 'heuristic';
  tool: 'tsc' | 'node-check' | 'test' | 'heuristic';
  command: string;
  file: string;
  line: number;
  column: number;
  message: string;
  raw: string;
  severity: 'error' | 'warning';
};

type CommandSpec = {
  key: 'tsc' | 'node-check' | 'test';
  argv: readonly string[];
  timeoutMs: number;
  maxBufferBytes: number;
};
```

`argv` is built in code. The client supplies no command, no argument, and no environment variable.

## Security model

1. Listen on `127.0.0.1` by default. Remote access requires a bearer token, TLS, and an explicit origin allowlist. No suffix matching.
2. The child environment is allowlisted: `PATH`, `HOME` pointed at a fresh temp dir, `LANG`, `NODE_ENV`, `CI`. Nothing from `process.env` reaches an imported repo. The Gemini key stays in the server process and is used only for operator-requested calls.
3. No user-supplied commands. No shell. No install scripts. No auto-install.
4. Tests run only when enabled, with the sanitized env, a hard timeout, and a capped buffer. Import code that fails this contract is reported, not executed.
5. Snapshot and prompt filters deny `.env*`, `*.pem`, `*.key`, `*credentials*`, and hidden directories by default.
6. Every file write goes through `resolveSafeFilePath`. No second path helper.
7. Workspaces expire. One TTL timer, one concurrency cap, one disk cap. `createdAt` at `repoManager.ts:92` is currently unused; it becomes the eviction key.
8. Client errors are `{ code, correlationId }`. Details go to server logs under that id.
9. `git reset --hard` is reachable only from the explicit reset endpoint, never as a side effect of a failed patch.

## Quality bar

- `package.json` gets a `test` script. It has none today.
- Delete the two stale tests. `server/swarmFixer.test.ts:7-8` expects 20 cursor profiles while `src/engine/swarmProfiles.ts` has 10. `server/swarmComposer.test.ts:15-16` expects two tasks while `buildFallbackFeaturePlan` (`swarmComposer.ts:112-142`) returns one. Both features are deleted, so both tests go.
- New tests cover the env sanitizer, path helper, command spec builder, snapshot secret filter, patch keep and revert, workspace eviction, auth, and CORS.
- One integration fixture repo with a failing test, a planted `.env`, and a traversal filename. Assert the secret is absent from the snapshot, absent from child env, traversal is rejected, and a regressing patch is reverted.
- Gate: `npm run lint`, `npm test`, `npm run build`, and one smoke scan against the fixture. No completion claim without running all four.
- No file over 300 lines, enforced in CI.

## Order of work

1. **Lock down.** Bind localhost, auth, exact CORS, sanitized env, remove `run-command`, remove secret files from snapshots, stable errors, TTL and caps. This ships before anything else.
2. **Delete theater.** Cursors, composer, demo, workspace import, speed and agent-count knobs, caller AI flags.
3. **Build the core.** `diagnose`, `patch`, `routes`, one SSE stream, client `AbortController`.
4. **Split the frontend.** Four views under 300 lines each, no animation state machine.
5. **Prove it.** Tests, CI gate, fixture smoke run, README rewritten to describe what the tool actually does.

## What I am not building

Multi-user accounts, hosted cloud, a database, a plugin system, more AI providers, autonomous fixes without re-verification, and a settings UI for secrets. The tool has one operator and one workspace at a time.
