export const WORKSPACE_TTL_MS = 30 * 60_000;
export const MAX_ACTIVE_WORKSPACES = 8;

export function isWorkspaceExpired(createdAt: number, now = Date.now()): boolean {
  return now - createdAt >= WORKSPACE_TTL_MS;
}
