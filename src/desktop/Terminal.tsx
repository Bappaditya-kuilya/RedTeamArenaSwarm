import { useEffect, useRef } from 'react';
import type { JSX } from 'react';

export type TerminalLine = { id: number; text: string; kind?: 'input'|'output'|'error'|'system' };

// Strip ANSI escape sequences (CSI + OSC) before rendering.
const ANSI_PATTERN = /\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b\[[0-?]*[ -/]*[@-~]/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '');
}

function resolveKind(line: TerminalLine, text: string): NonNullable<TerminalLine['kind']> {
  if (text.startsWith('error:') || text.includes('ERROR')) return 'error';
  if (text.startsWith('$ ')) return 'input';
  return line.kind ?? 'output';
}

export function Terminal({ lines, fontSize }: { lines: TerminalLine[]; fontSize: number }): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [lines]);

  return (
    <div
      ref={containerRef}
      className="terminal"
      role="log"
      aria-live="polite"
      style={{
        fontFamily: 'monospace',
        fontSize: `${fontSize}px`,
        lineHeight: 1.2,
        overflowY: 'auto',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      }}
    >
      <style>{`
        @keyframes terminal-cursor-blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
        .terminal-cursor {
          display: inline-block;
          width: 0.6em;
          height: 1em;
          background: currentColor;
          vertical-align: text-bottom;
          animation: terminal-cursor-blink 1s steps(1) infinite;
        }
      `}</style>
      {lines.map((line, index) => {
        const text = stripAnsi(line.text);
        const isLast = index === lines.length - 1;
        return (
          <div
            key={line.id}
            className="terminal-line"
            data-kind={resolveKind(line, text)}
            style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
          >
            {text}
            {isLast && <span className="terminal-cursor" />}
          </div>
        );
      })}
    </div>
  );
}
