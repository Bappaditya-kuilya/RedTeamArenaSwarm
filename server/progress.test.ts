import test from 'node:test';
import assert from 'node:assert/strict';
import { emitProgress, subscribe, type ProgressEvent } from './progress.ts';

const event: ProgressEvent = {
  type: 'progress',
  agentId: 'tsc',
  agentName: 'TypeScript',
  color: '#3178c6',
  phase: 'scanning',
  filePath: 'src/app.ts',
  line: 1,
};

test('progress events reach only subscribers of the same workspace', () => {
  let received: ProgressEvent | null = null;
  const off = subscribe('ws-a', (e) => { received = e; });
  const offOther = subscribe('ws-b', () => { throw new Error('wrong workspace'); });

  emitProgress('ws-b', { ...event, phase: 'verifying' });
  assert.equal(received, null);

  emitProgress('ws-a', event);
  assert.deepEqual(received, event);

  off();
  offOther();
});

test('unsubscribed listeners stop receiving events', () => {
  let count = 0;
  const off = subscribe('ws-c', () => { count++; });
  emitProgress('ws-c', event);
  off();
  emitProgress('ws-c', event);
  assert.equal(count, 1);
});
