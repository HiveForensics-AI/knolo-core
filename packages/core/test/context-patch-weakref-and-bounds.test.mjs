import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { makeContextPatch } from '../dist/index.js';

test('makeContextPatch rejects prototype-stripped WeakRef and FinalizationRegistry for options and hits', () => {
  const validHits = [
    { blockId: 1, score: 1, text: 'Valid hit text.', source: 'doc-1' },
  ];
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { budget: 'mini', text: 'spoofed' }
  );
  const crossWeakRef = Object.assign(
    vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), Object.prototype)'),
    { budget: 'mini', text: 'spoofed' }
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
    { budget: 'mini', text: 'spoofed' }
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    { budget: 'mini', text: 'spoofed' }
  );

  for (const exotic of [strippedWeakRef, crossWeakRef, strippedReg, crossReg]) {
    assert.throws(() => makeContextPatch(validHits, exotic), TypeError);
    assert.throws(() => makeContextPatch([exotic]), TypeError);
  }
});

test('makeContextPatch rejects invalid proxy hits lengths and stops immediately on mid-hit length mutation', () => {
  for (const badLen of [-1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => makeContextPatch(badProxy), TypeError);
  }

  // Mutating hits.length inside h.text getter must fail before reading h.source.
  let sourceReads = 0;
  const mutatingHits = [
    {
      blockId: 1,
      score: 1,
      get text() {
        mutatingHits.length = 0;
        return 'first hit text';
      },
      get source() {
        sourceReads += 1;
        return 'doc-1';
      },
    },
  ];
  assert.throws(() => makeContextPatch(mutatingHits), /mutated/i);
  assert.equal(sourceReads, 0);
});
