import assert from 'node:assert/strict';
import test from 'node:test';
import { createCortex, forget, linkMemories, remember } from '../dist/index.js';

test('memory cortex validates plain options/provenance, single-read confidence, and dense log ops', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.throws(
    () => createCortex(strippedDate),
    /options must be a plain object/i
  );
  assert.throws(
    () => createCortex({ now: 'not-a-fn' }),
    /now option must be a function/i
  );

  const sparseOps = new Array(2);
  assert.throws(
    () => createCortex({ log: { version: 1, ops: sparseOps } }),
    /must not be sparse/i
  );

  const base = createCortex({ actor: 'alice', now: () => 100 });
  const r1 = remember(base, { kind: 'fact', text: 'A' });
  const r2 = remember(r1.cortex, { kind: 'fact', text: 'B' });

  assert.throws(
    () => forget(r2.cortex, r1.memory.id, strippedDate),
    /provenance must be a plain object/i
  );

  // Single-read confidence getter prevents ID vs op divergence, and -0/out-of-range is rejected
  assert.throws(
    () =>
      linkMemories(r2.cortex, r1.memory.id, r2.memory.id, 'supports', {
        confidence: -0,
      }),
    /confidence/i
  );
  let confReads = 0;
  const prov = {};
  Object.defineProperty(prov, 'confidence', {
    enumerable: true,
    get() {
      confReads += 1;
      return confReads === 1 ? 0.8 : 0.1;
    },
  });
  const linked = linkMemories(
    r2.cortex,
    r1.memory.id,
    r2.memory.id,
    'supports',
    prov
  );
  assert.equal(confReads, 1);
  assert.equal(linked.link.confidence, 0.8);
  assert.equal(linked.op.confidence, 0.8);
});

test('createCortex starts empty when a host has no stored log yet', () => {
  // What `JSON.parse(localStorage.getItem(key))` returns before the first save.
  const stored = new Map();
  const load = () => JSON.parse(stored.get('memory') ?? 'null');
  const first = createCortex({ actor: 'app', now: () => 7, log: load() });
  assert.deepEqual(first.log, { version: 1, ops: [] });
  assert.deepEqual(first.memories, []);

  const { cortex, memory } = remember(first, { kind: 'fact', text: 'A' });
  stored.set('memory', JSON.stringify(cortex.log));
  const second = createCortex({ actor: 'app', now: () => 7, log: load() });
  assert.deepEqual(second.memories, [memory]);

  const { now, ...rest } = createCortex({ actor: null, now: null, log: null });
  const { now: clock, ...defaults } = createCortex();
  assert.deepEqual(rest, defaults);
  assert.equal(typeof now, typeof clock);

  // Anything else that is not a log is still an error.
  for (const log of ['', 0, false, [], {}]) {
    assert.throws(() => createCortex({ log }), /must be a valid MemoryLogV1/);
  }
});
