import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface CommandSpec {
  readonly argv: readonly string[];
  readonly timeoutMs: number;
  readonly maxBufferBytes: number;
}

export function buildChildEnv(homeDir: string): Record<string, string> {
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: homeDir,
    LANG: 'C.UTF-8',
    NODE_ENV: 'test',
    CI: '1',
  };
}

export async function runTrusted(spec: CommandSpec, cwd: string) {
  const [cmd, ...args] = spec.argv;
  if (!cmd) throw new Error('CommandSpec needs an executable.');

  const home = await mkdtemp(path.join(tmpdir(), 'swarm-env-'));
  try {
    return await execFileAsync(cmd, args, {
      cwd,
      timeout: spec.timeoutMs,
      maxBuffer: spec.maxBufferBytes,
      env: buildChildEnv(home),
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}
