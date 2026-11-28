import { useCallback, useEffect, useRef, useState } from 'react';
import { checkSupport, createKernel } from 'unkernel/web';
import type { TerminalLine } from './Terminal';
import { runDemo } from './demoScript';

export type KernelStatus = 'checking'|'booting'|'running'|'halted'|'error';

type Kernel = Awaited<ReturnType<typeof createKernel>>;

const MAX_LINES = 2000;
const BOOT_DELAY_MS = 400;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function useKernel(): {
  status: KernelStatus;
  lines: TerminalLine[];
  progress: number;
  error: string | null;
  reboot: () => void;
} {
  const [status, setStatus] = useState<KernelStatus>('checking');
  const [lines, setLines] = useState<TerminalLine[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [bootNonce, setBootNonce] = useState(0);

  // Signalling a running demo/reboot does not need to re-render.
  const cancelledRef = useRef<{ current: boolean }>({ current: false });
  const vmRef = useRef<Kernel | null>(null);
  const lineIdRef = useRef(0);

  const appendLine = useCallback((text: string, kind: TerminalLine['kind'] = 'output') => {
    const id = lineIdRef.current++;
    setLines((prev) => {
      const next = [...prev, { id, text, kind }];
      return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    cancelledRef.current.current = false;
    vmRef.current = null;

    void (async () => {
      try {
        setStatus('checking');
        setProgress(0);
        setError(null);

        const support = await checkSupport();
        if (!active) return;

        if (!support.ok) {
          const message = support.problems.join('\n') || 'environment cannot run the kernel';
          setError(message);
          appendLine(message, 'error');
          setStatus('error');
          return;
        }

        setStatus('booting');
        setProgress(0.15);
        await sleep(60);
        if (!active) return;

        setProgress(0.45);
        await sleep(60);
        if (!active) return;

        setProgress(0.8);
        const vm = await createKernel();
        if (!active) return;
        vmRef.current = vm;

        // Output arrives as arbitrary byte chunks; buffer partial lines between chunks.
        const decoder = new TextDecoder();
        let buffer = '';
        vm.onOutput((bytes: Uint8Array) => {
          if (!active || cancelledRef.current.current) return;
          buffer += decoder.decode(bytes, { stream: true });
          const parts = buffer.split('\n');
          buffer = parts.pop() ?? '';
          for (const text of parts) {
            if (text.length > 0) appendLine(text);
          }
        });

        void vm.exited.then((exit) => {
          if (!active || cancelledRef.current.current) return;
          setStatus('halted');
          appendLine(`kernel halted (code ${exit.code})`, 'system');
        }).catch(() => {
          // An already-halted or replaced guest is not an error for the UI.
        });

        setStatus('running');
        setProgress(1);

        // createKernel resolves at kernel start, not at the shell prompt.
        await sleep(BOOT_DELAY_MS);
        if (!active || cancelledRef.current.current) return;
        await runDemo(vm.write.bind(vm), cancelledRef.current);
      } catch (err) {
        if (!active) return;
        const message = (err instanceof Error ? err.message : String(err)).split('\n')[0];
        setError(message);
        appendLine(`error: ${message}`, 'error');
        setStatus('error');
      }
    })();

    return () => {
      active = false;
      cancelledRef.current.current = true;
    };
  }, [bootNonce, appendLine]);

  const reboot = useCallback(() => {
    cancelledRef.current.current = true;
    try {
      vmRef.current?.write('poweroff\n');
    } catch {
      // Best effort: the guest may already be gone.
    }
    setLines([]);
    setError(null);
    setProgress(0);
    setStatus('checking');
    setBootNonce((value) => value + 1);
  }, []);

  return { status, lines, progress, error, reboot };
}
