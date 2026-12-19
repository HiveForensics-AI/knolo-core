import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMemoryInput } from '../dist/index.js';

test('normalizeMemoryInput snapshots labels once to prevent TOCTOU getter swaps', () => {
  let reads = 0;
  const labels = [];
  Object.defineProperty(labels, '0', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'safe.tag' : 'injected.tag';
    },
  });
  labels.length = 1;

  const engram = normalizeMemoryInput({
    kind: 'note',
    text: 'Check TOCTOU snapshot',
    labels,
  });
  assert.equal(reads, 1);
  assert.deepEqual(engram.labels, ['safe.tag']);

  const shrinking = [];
  Object.defineProperty(shrinking, '0', {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 0;
      return 'safe.tag';
    },
  });
  shrinking.length = 1;
  assert.throws(
    () =>
      normalizeMemoryInput({
        kind: 'note',
        text: 'Mutated length',
        labels: shrinking,
      }),
    /length changed/
  );
});
