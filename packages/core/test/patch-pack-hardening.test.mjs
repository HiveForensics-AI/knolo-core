import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildPack, mountPack } from '../dist/index.js';
import {
  appendPatch,
  applyPatchPack,
  createPatchPack,
  deserializePatchPack,
  mergePatchPacks,
  serializePatchPack,
} from '../dist/patch_pack.js';

const BASE_FP = 'sha256:0123456789abcdef';

test('normalizePatchPack snapshots fields once and prevents TOCTOU getter mutation', () => {
  let opReads = 0;
  let textReads = 0;
  const mutatingOp = {
    get op() {
      opReads += 1;
      return opReads === 1 ? 'upsert' : 'remove';
    },
    id: 'doc-1',
    ts: 10,
    actor: 'alice',
    doc: {
      id: 'doc-1',
      get text() {
        textReads += 1;
        return textReads === 1 ? 'safe text' : '';
      },
      heading: 'H1',
    },
  };

  const pack = appendPatch(
    { version: 1, baseFingerprint: BASE_FP, ops: [] },
    mutatingOp
  );
  assert.equal(opReads, 1);
  assert.equal(textReads, 1);
  assert.equal(pack.ops.length, 1);
  assert.equal(pack.ops[0].op, 'upsert');
  assert.equal(pack.ops[0].doc.text, 'safe text');
});

test('patch pack rejects inherited prototype fields, non-plain objects, and sparse ops arrays', () => {
  const inheritedPack = Object.create({
    version: 1,
    baseFingerprint: BASE_FP,
    ops: [],
  });
  assert.throws(() => serializePatchPack(inheritedPack), /Invalid patch pack/);

  const sparseOps = new Array(2);
  sparseOps[0] = { op: 'remove', id: 'doc-1', ts: 1, actor: 'alice' };
  assert.throws(
    () =>
      serializePatchPack({
        version: 1,
        baseFingerprint: BASE_FP,
        ops: sparseOps,
      }),
    /must not be sparse/
  );

  const inheritedOp = Object.create({
    op: 'remove',
    id: 'doc-1',
    ts: 1,
    actor: 'alice',
  });
  assert.throws(
    () =>
      appendPatch(
        { version: 1, baseFingerprint: BASE_FP, ops: [] },
        inheritedOp
      ),
    /Invalid patch operation/
  );

  assert.throws(
    () => serializePatchPack({ version: 1, baseFingerprint: '   ', ops: [] }),
    /Invalid patch pack/
  );
});

test('deserializePatchPack rejects non-Uint8Array, spoofed TypedArray tags, and detached buffers', () => {
  assert.throws(
    () => deserializePatchPack('{"version":1}'),
    /expected Uint8Array/
  );
  const spoofed = { [Symbol.toStringTag]: 'Uint8Array', byteLength: 2 };
  assert.throws(() => deserializePatchPack(spoofed), /expected Uint8Array/);

  const bytes = serializePatchPack({
    version: 1,
    baseFingerprint: BASE_FP,
    ops: [{ op: 'remove', id: 'doc-1', ts: -0, actor: 'alice' }],
  });
  const roundTripped = deserializePatchPack(bytes);
  assert.equal(Object.is(roundTripped.ops[0].ts, -0), false);
  assert.equal(roundTripped.ops[0].ts, 0);

  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab = new ArrayBuffer(8);
    const view = new Uint8Array(ab);
    ab.transfer();
    assert.throws(
      () => deserializePatchPack(view),
      /detached or invalid Uint8Array/
    );
  }
});

test('comparePatchOps orders deterministically bytewise without pipe-delimiter collisions', () => {
  const opA = {
    op: 'upsert',
    id: 'doc-1',
    ts: 1,
    actor: 'alice',
    doc: { id: 'doc-1', text: 'a|b', heading: 'c' },
  };
  const opB = {
    op: 'upsert',
    id: 'doc-1',
    ts: 1,
    actor: 'alice',
    doc: { id: 'doc-1', text: 'a', heading: 'b|c' },
  };
  const opC = {
    op: 'upsert',
    id: 'doc-1',
    ts: 1,
    actor: 'alice',
    doc: { id: 'doc-1', text: 'a', heading: '' },
  };
  const opD = {
    op: 'upsert',
    id: 'doc-1',
    ts: 1,
    actor: 'alice',
    doc: { id: 'doc-1', text: 'a' },
  };

  const merged1 = mergePatchPacks(
    { version: 1, baseFingerprint: BASE_FP, ops: [opA, opB] },
    { version: 1, baseFingerprint: BASE_FP, ops: [opC, opD] }
  );
  const merged2 = mergePatchPacks(
    { version: 1, baseFingerprint: BASE_FP, ops: [opD, opC] },
    { version: 1, baseFingerprint: BASE_FP, ops: [opB, opA] }
  );

  assert.deepEqual(merged1.ops, merged2.ops);
  // Deterministic tuple order: text 'a' (undefined heading < '' heading < 'b|c' heading) before text 'a|b'
  assert.equal(merged1.ops[0].doc.text, 'a');
  assert.equal(merged1.ops[0].doc.heading, undefined);
  assert.equal(merged1.ops[1].doc.heading, '');
  assert.equal(merged1.ops[2].doc.heading, 'b|c');
  assert.equal(merged1.ops[3].doc.text, 'a|b');
});

class Fields {
  constructor(fields) {
    Object.assign(this, fields);
  }
}
class Article extends Fields {}

test('patch packs accept class instances and records of another realm', async () => {
  const doc = { id: 'pump', text: 'Check the pump valve.', heading: 'Pump' };
  const op = { op: 'upsert', id: 'pump', ts: 1, actor: 'alice', doc };
  const base = await mountPack({
    src: await buildPack([{ id: 'base', text: 'Base text.' }]),
  });
  const plain = createPatchPack(base, [op]);
  const foreign = (value) => vm.runInNewContext(`(${JSON.stringify(value)})`);

  const sources = {
    'a class document': { ...op, doc: new Fields(doc) },
    'a document of a derived class': { ...op, doc: new Article(doc) },
    'a document without a prototype': {
      ...op,
      doc: Object.assign(Object.create(null), doc),
    },
    'a class operation': new Fields(op),
    'an operation of another realm': foreign(op),
  };
  for (const [name, source] of Object.entries(sources)) {
    const patch = createPatchPack(base, [source]);
    assert.deepEqual(patch, plain, name);
    assert.deepEqual(appendPatch(createPatchPack(base), source), plain, name);
    const live = await applyPatchPack(base, { ...plain, ops: [source] });
    assert.deepEqual(
      live.query('valve').map((hit) => hit.source),
      ['pump'],
      name
    );
  }
  for (const patch of [new Fields(plain), foreign(plain)]) {
    assert.deepEqual(mergePatchPacks(patch, createPatchPack(base)), plain);
    assert.deepEqual(serializePatchPack(patch), serializePatchPack(plain));
  }
});

test('patch packs still reject inherited fields, built-ins, and revoked proxies', () => {
  const empty = { version: 1, baseFingerprint: BASE_FP, ops: [] };
  const doc = { id: 'doc-1', text: 'safe text' };
  const op = { op: 'upsert', id: 'doc-1', ts: 1, actor: 'alice', doc };

  class Inherited {
    id = 'doc-1';
    get text() {
      return 'inherited text';
    }
  }
  assert.throws(
    () => appendPatch(empty, { ...op, doc: new Inherited() }),
    /doc\.text must be non-empty/
  );

  const { proxy, revoke } = Proxy.revocable(new Fields(doc), {});
  revoke();
  // A built-in stays a built-in without its prototype, or behind that of a class.
  const builtins = [null, Fields.prototype].flatMap((prototype) =>
    [
      new Map(),
      new Set(),
      new WeakMap(),
      new WeakSet(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      Promise.resolve(),
      new ArrayBuffer(1),
      new SharedArrayBuffer(1),
      new DataView(new ArrayBuffer(1)),
      new Uint8Array(1),
      new Date(0),
      /x/,
      new Error('x'),
      Object('x'),
      Object(1),
      Object(true),
      Object(1n),
      Object(Symbol('x')),
    ].map((value) => Object.setPrototypeOf(value, prototype))
  );
  for (const value of [proxy, ...builtins]) {
    if (value !== proxy) Object.assign(value, doc);
    assert.throws(
      () => appendPatch(empty, { ...op, doc: value }),
      /expected upsert or remove/
    );
    if (value !== proxy) Object.assign(value, op, empty);
    assert.throws(() => appendPatch(empty, value), /^Error: Invalid patch op/);
    assert.throws(
      () => serializePatchPack(value),
      /^Error: Invalid patch pack/
    );
  }
});
