import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCortex,
  forget,
  labelMemory,
  linkMemories,
  remember,
} from '../dist/index.js';

test('createCortex reads log.ops once, detects mid-loop ops mutation, and rejects arguments/WeakRef options', () => {
  // Double-read getter TOCTOU on log.ops must read ops exactly once.
  let opsReads = 0;
  const toctouLog = { version: 1 };
  Object.defineProperty(toctouLog, 'ops', {
    enumerable: true,
    get() {
      opsReads += 1;
      return opsReads === 1 ? [] : 'corrupted-second-read';
    },
  });
  const c = createCortex({ log: toctouLog });
  assert.equal(opsReads, 1);
  assert.deepEqual(c.log.ops, []);

  // Mutating rawOps.length during traversal must fail closed.
  const base = createCortex({ actor: 'alice', now: () => 10 });
  const r1 = remember(base, { kind: 'fact', text: 'immutable log' });
  const mutatingOps = [r1.op];
  Object.defineProperty(mutatingOps, 0, {
    enumerable: true,
    get() {
      mutatingOps.push(r1.op);
      return r1.op;
    },
  });
  assert.throws(
    () => createCortex({ log: { version: 1, ops: mutatingOps } }),
    /mutated during traversal/i
  );

  // Arguments object and prototype-stripped WeakRef must be rejected as exotic.
  const argsObj = (function () {
    return arguments;
  })();
  assert.throws(() => createCortex(argsObj), /plain object/i);
  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, Object.prototype);
  assert.throws(() => createCortex(strippedWeakRef), /plain object/i);
});

test('cortex write helpers validate cortex object, own fields, and string ids/endpoints', () => {
  const base = createCortex({ actor: 'alice', now: () => 100 });
  const r1 = remember(base, { kind: 'fact', text: 'Alpha' });

  // Null / exotic / prototype-inherited cortex objects fail closed with domain errors (not raw TypeError).
  for (const badCortex of [null, undefined, Object.create(base)]) {
    assert.throws(
      () => remember(badCortex, { kind: 'fact', text: 'x' }),
      /plain object/i
    );
    assert.throws(() => forget(badCortex, r1.memory.id), /plain object/i);
    assert.throws(
      () => labelMemory(badCortex, r1.memory.id, ['tag']),
      /plain object/i
    );
    assert.throws(
      () => linkMemories(badCortex, r1.memory.id, r1.memory.id, 'supports'),
      /plain object/i
    );
  }

  // Non-string ids and endpoints must fail closed.
  assert.throws(() => forget(r1.cortex, null), /Memory id must be a string/i);
  assert.throws(
    () => labelMemory(r1.cortex, 42, ['tag']),
    /Memory id must be a string/i
  );
  assert.throws(
    () => linkMemories(r1.cortex, null, r1.memory.id, 'supports'),
    /endpoints must be strings/i
  );
  assert.throws(
    () => linkMemories(r1.cortex, r1.memory.id, 123, 'supports'),
    /endpoints must be strings/i
  );

  // Single-read cortex.actor/now/log snapshot prevents TOCTOU divergence across write.
  let actorReads = 0;
  const toctouCortex = {
    version: 1,
    now: () => 200,
    log: r1.cortex.log,
    memories: r1.cortex.memories,
  };
  Object.defineProperty(toctouCortex, 'actor', {
    enumerable: true,
    get() {
      actorReads += 1;
      return actorReads === 1 ? 'bob' : 'mallory';
    },
  });
  const res = remember(toctouCortex, { kind: 'fact', text: 'Single read' });
  assert.equal(actorReads, 1);
  assert.equal(res.memory.actor, 'bob');
  assert.equal(res.cortex.actor, 'bob');
});
