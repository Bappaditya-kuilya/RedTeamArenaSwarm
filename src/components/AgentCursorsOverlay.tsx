import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { ProgressEvent } from '../types/ide';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') || '';
const apiUrl = (path: string) => `${API_BASE}${path}`;

const AGENTS = [
  { id: 'tsc', name: 'TypeScript', color: '#4dabf7' },
  { id: 'tests', name: 'Tests', color: '#69db7c' },
  { id: 'fixer', name: 'Repair', color: '#ffd43b' },
] as const;

type Target = {
  filePath: string;
  line: number;
  phase: string;
  detail?: string;
  name: string;
  color: string;
};

type Position = { x: number; y: number };

interface Props {
  workspaceId: string | null;
  containerRef: RefObject<HTMLDivElement | null>;
}

function resolveTarget(container: HTMLElement, target: Target): Position | null {
  const panes = Array.from(container.querySelectorAll<HTMLElement>('[data-editor-pane]'));
  const pane = panes.find((p) => p.dataset.filePath === target.filePath);
  if (!pane) return null;
  const line = pane.querySelector<HTMLElement>(`[data-line="${target.line}"]`);
  if (!line) return null;

  const containerRect = container.getBoundingClientRect();
  const lineRect = line.getBoundingClientRect();
  return {
    x: lineRect.left - containerRect.left + 14,
    y: lineRect.top - containerRect.top + 1,
  };
}

export function AgentCursorsOverlay({ workspaceId, containerRef }: Props) {
  const targets = useRef<Record<string, Target>>({});
  const positions = useRef<Record<string, Position>>({});
  const elements = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    targets.current = {};
    if (!workspaceId) return;

    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(apiUrl(`/api/repo/${workspaceId}/progress`), {
          signal: controller.signal,
        });
        if (!response.ok || !response.body) return;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          for (;;) {
            const boundary = buffer.indexOf('\n\n');
            if (boundary < 0) break;
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const event = JSON.parse(dataLine.slice(6)) as ProgressEvent;
              if (event.type !== 'progress') continue;
              const agent = AGENTS.find((a) => a.id === event.agentId);
              if (!agent) continue;
              targets.current[event.agentId] = {
                filePath: event.filePath,
                line: event.line,
                phase: event.phase,
                detail: event.detail,
                name: agent.name,
                color: agent.color,
              };
              if (!positions.current[event.agentId]) {
                const container = containerRef.current;
                if (container) {
                  const point = resolveTarget(container, targets.current[event.agentId]);
                  if (point) positions.current[event.agentId] = point;
                }
              }
            } catch {
              // Ignore malformed frames; a later event will reposition the agent.
            }
          }
        }
      } catch {
        // Stream closed or aborted. Cursors simply hold their last position.
      }
    })();

    return () => controller.abort();
  }, [workspaceId, containerRef]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const container = containerRef.current;
      if (container) {
        for (const agent of AGENTS) {
          const target = targets.current[agent.id];
          const element = elements.current[agent.id];
          if (!element) continue;

          if (!target) {
            element.style.opacity = '0';
            continue;
          }

          const point = resolveTarget(container, target);
          if (!point) {
            element.style.opacity = '0';
            continue;
          }

          const current = positions.current[agent.id] ?? point;
          const next = {
            x: current.x + (point.x - current.x) * 0.14,
            y: current.y + (point.y - current.y) * 0.14,
          };
          positions.current[agent.id] = next;
          element.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
          element.style.opacity = '1';
          element.dataset.phase = target.phase;
          const label = element.querySelector<HTMLElement>('[data-label]');
          if (label) label.textContent = target.detail ? `${target.name} · ${target.detail}` : target.name;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [containerRef]);

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden="true">
      {AGENTS.map((agent) => (
        <div
          key={agent.id}
          ref={(node) => { elements.current[agent.id] = node; }}
          className="agent-cursor absolute left-0 top-0 opacity-0"
          style={{ color: agent.color }}
        >
          <svg width="16" height="18" viewBox="0 0 16 18" fill="none" aria-hidden="true">
            <path d="M1 1L1 14.5L4.8 11.1L7.3 16.8L9.9 15.6L7.4 10.1L12.6 9.9L1 1Z" fill="currentColor" stroke="#0b0b0b" strokeWidth="1" />
          </svg>
          <span data-label className="agent-cursor-label">{agent.name}</span>
        </div>
      ))}
    </div>
  );
}
