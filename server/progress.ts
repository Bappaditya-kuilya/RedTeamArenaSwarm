export type ProgressPhase = 'scanning' | 'patching' | 'verifying' | 'done';

export interface ProgressEvent {
  type: 'progress';
  agentId: string;
  agentName: string;
  color: string;
  phase: ProgressPhase;
  filePath: string;
  line: number;
  column?: number;
  detail?: string;
}

type Listener = (event: ProgressEvent) => void;

const listeners = new Map<string, Set<Listener>>();

export function subscribe(workspaceId: string, listener: Listener): () => void {
  let set = listeners.get(workspaceId);
  if (!set) {
    set = new Set();
    listeners.set(workspaceId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set?.size === 0) listeners.delete(workspaceId);
  };
}

export function emitProgress(workspaceId: string, event: ProgressEvent): void {
  const set = listeners.get(workspaceId);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(event);
    } catch {
      // A broken SSE client must not break the scan or patch operation.
    }
  }
}
