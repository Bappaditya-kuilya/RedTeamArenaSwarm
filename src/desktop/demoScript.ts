// Short, safe busybox commands run against the live guest shell after boot.
export const DEMO_COMMANDS: string[] = [
  'uname -a',
  'cat /etc/os-release',
  'ls -la /',
  'echo "hello from a real kernel"',
  'ps',
  'free -m',
  'date',
];

const STEP_DELAY_MS = 750;

// Feeds commands into vm.write one at a time, leaving the shell open at the end.
export function runDemo(
  write: (text: string) => void,
  cancelled: { current: boolean },
): Promise<void> {
  return new Promise<void>((resolve) => {
    let index = 0;

    const step = () => {
      if (cancelled.current || index >= DEMO_COMMANDS.length) {
        resolve();
        return;
      }

      try {
        write(`${DEMO_COMMANDS[index++]}\n`);
      } catch {
        // Guest may have halted mid-demo; stop quietly.
        resolve();
        return;
      }

      setTimeout(step, STEP_DELAY_MS);
    };

    step();
  });
}
