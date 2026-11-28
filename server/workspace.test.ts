import test from 'node:test';
import assert from 'node:assert/strict';
import { isWorkspaceExpired, WORKSPACE_TTL_MS } from './workspace.ts';

test('isWorkspaceExpired keeps fresh workspaces and expires old ones', () => {
  assert.equal(isWorkspaceExpired(1000, 1000), false);
  assert.equal(isWorkspaceExpired(1000, 1000 + WORKSPACE_TTL_MS - 1), false);
  assert.equal(isWorkspaceExpired(1000, 1000 + WORKSPACE_TTL_MS), true);
  assert.equal(isWorkspaceExpired(1000, 1000 + WORKSPACE_TTL_MS + 1), true);
});
