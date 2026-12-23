import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCortex,
  forget,
  labelMemory,
  linkMemories,
  remember,
} from '../dist/index.js';

test('createCortex validates options, actor, clock, and falsy or malformed logs', () => {
  assert.throws(() => createCortex(null), /options/i);
  assert.throws(() => createCortex([]), /options/i);
  assert.throws(() => createCortex({ actor: '' }), /actor/i);
  assert.throws(() => createCortex({ actor: '   ' }), /actor/i);
  assert.throws(() => createCortex({ now: 123 }), /function/i);

  for (const log of [
    null,
    false,
    0,
    '',
    [],
    { version: 2, ops: [] },
    { version: 1, ops: null },
  ]) {
    assert.throws(() => createCortex({ log }), /log/i);
  }

  const inherited = Object.create({ actor: 'evil', log: null, now: 123 });
  assert.throws(() => createCortex(inherited), /options/i);
  const c = createCortex(Object.create(null));
  assert.equal(c.actor, 'cortex');
  assert.equal(c.memories.length, 0);

  const strippedErr = Object.setPrototypeOf(new Error('x'), Object.prototype);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const badOpts of [
    new Date(),
    strippedErr,
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    revoked.proxy,
  ]) {
    assert.throws(() => createCortex(badOpts), /options/i);
  }
  const revokedOps = Proxy.revocable([], {});
  revokedOps.revoke();
  assert.throws(
    () => createCortex({ log: { version: 1, ops: revokedOps.proxy } }),
    /log/i
  );
});

test('forget, labelMemory, and linkMemories validate ids, relation, provenance, and confidence', () => {
  const base = createCortex({ actor: 'alice', now: () => 100 });
  const added = remember(base, { kind: 'note', text: 'Alpha memory' });
  const id = added.memory.id;

  assert.throws(() => forget(added.cortex, ''), /id/i);
  assert.throws(() => forget(added.cortex, 123), /id/i);
  assert.throws(() => forget(added.cortex, id, null), /provenance/i);
  assert.throws(() => forget(added.cortex, id, { actor: '   ' }), /actor/i);

  assert.throws(() => labelMemory(added.cortex, '', ['a']), /id/i);
  assert.throws(
    () => labelMemory(added.cortex, id, ['a'], null),
    /provenance/i
  );
  assert.throws(
    () => labelMemory(added.cortex, id, ['a'], { actor: '' }),
    /actor/i
  );

  assert.throws(() => linkMemories(added.cortex, '', 'target', 'rel'), /from/i);
  assert.throws(() => linkMemories(added.cortex, id, '', 'rel'), /to/i);
  assert.throws(
    () => linkMemories(added.cortex, id, 'target', '   '),
    /relation/i
  );
  assert.throws(
    () => linkMemories(added.cortex, id, 'target', 'rel', null),
    /provenance/i
  );
  assert.throws(
    () => linkMemories(added.cortex, id, 'target', 'rel', { actor: '  ' }),
    /actor/i
  );
  for (const confidence of [NaN, Infinity, -Infinity, '0.5', null]) {
    assert.throws(
      () => linkMemories(added.cortex, id, 'target', 'rel', { confidence }),
      /confidence/i
    );
  }

  // Valid confidence clamps consistently to [0, 1] and preserves normal behavior
  const linked = linkMemories(added.cortex, id, 'target', 'rel', {
    confidence: 1.5,
  });
  assert.equal(linked.link.confidence, 1);
  assert.equal(linked.op.op, 'link');
  if (linked.op.op === 'link') assert.equal(linked.op.confidence, 1);
});
