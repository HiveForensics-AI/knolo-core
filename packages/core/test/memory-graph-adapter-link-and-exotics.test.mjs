import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

function makeMemory(overrides = {}) {
  return {
    version: 1,
    id: 'mem_1',
    kind: 'note',
    text: 'Graph adapter checks',
    labels: ['ops'],
    ts: 10,
    actor: 'alice',
    links: [],
    ...overrides,
  };
}

function makeLink(overrides = {}) {
  return {
    version: 1,
    id: 'lnk_1',
    from: 'mem_1',
    to: 'mem_2',
    relation: 'supports',
    ts: 12,
    actor: 'alice',
    ...overrides,
  };
}

test('memoryToClaimOps rejects invalid version, non-string link.from, and invalid link.confidence', () => {
  // Invalid memory version fails closed while omitted/1 passes.
  assert.throws(
    () => memoryToClaimOps(makeMemory({ version: 2 })),
    /Memory version must be 1/i
  );
  assert.throws(
    () => memoryToClaimOps(makeMemory({ version: '1' })),
    /Memory version must be 1/i
  );

  // Invalid link version fails closed.
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: [makeLink({ version: 2 })] })),
    /link version must be 1/i
  );

  // Explicit non-string link.from must fail closed instead of silently coercing to ''.
  for (const badFrom of [null, 123, {}, []]) {
    assert.throws(
      () =>
        memoryToClaimOps(makeMemory({ links: [makeLink({ from: badFrom })] })),
      /link from must be a string/i
    );
  }

  // Omitted link.from still works for legacy link objects.
  const omittedFrom = makeLink();
  delete omittedFrom.from;
  const ops = memoryToClaimOps(makeMemory({ links: [omittedFrom] }));
  assert.ok(ops.some((op) => op.op === 'add_edge' && op.p === 'supports'));

  // Invalid link.confidence (-0, NaN, out-of-range, non-number) must fail closed.
  for (const badConf of [-0, -0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY, '0.5', null]) {
    assert.throws(
      () =>
        memoryToClaimOps(
          makeMemory({ links: [makeLink({ confidence: badConf })] })
        ),
      /confidence/i
    );
  }

  // Valid confidence values (0, 0.5, 1) succeed.
  for (const okConf of [0, 0.5, 1]) {
    const validOps = memoryToClaimOps(
      makeMemory({ links: [makeLink({ confidence: okConf })] })
    );
    assert.ok(validOps.some((op) => op.op === 'add_edge'));
  }
});

test('memoryToClaimOps rejects prototype-stripped WeakRef and FinalizationRegistry exotics', () => {
  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, Object.prototype);
  Object.assign(strippedWeakRef, makeMemory());
  assert.throws(() => memoryToClaimOps(strippedWeakRef), /plain object/i);

  const strippedReg = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(strippedReg, Object.prototype);
  Object.assign(strippedReg, makeLink());
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: [strippedReg] })),
    /plain object/i
  );
});
