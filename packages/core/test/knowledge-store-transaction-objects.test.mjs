import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KnowledgeImageStoreV5, createKnowledgeImageV5 } from '../dist/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function store() {
  return new KnowledgeImageStoreV5(
    createKnowledgeImageV5({
      actor: 'store-test',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('base'), meta: {} }],
    })
  );
}

// A rejected entry must leave nothing queued: the commit holds the base chunk only.
function assertNothingQueued(tx) {
  assert.equal(tx.objects.length, 0);
  assert.deepEqual(
    tx.commit().objects.map((object) => decoder.decode(object.bytes)),
    ['base']
  );
}

test('V5 transactions reject object bytes that are not a Uint8Array', () => {
  // On main, 'hello' committed an empty chunk, 3 and '5' committed zero bytes,
  // and a Uint16Array or plain array was copied value by value into bytes.
  const notBytes = [
    'hello',
    '5',
    3,
    null,
    undefined,
    [104, 105],
    new Uint16Array([1, 256]),
    new Uint8ClampedArray([1, 2]),
    new ArrayBuffer(2),
    new DataView(new ArrayBuffer(2)),
    { 0: 1, length: 1 },
    { 0: 1, length: 1, [Symbol.toStringTag]: 'Uint8Array' },
  ];
  for (const bytes of notBytes) {
    const target = store();
    const tx = target.beginTransaction();
    assert.throws(() => tx.addObject({ kind: 'chunk', bytes, meta: {} }), /^Error: V5 transaction object bytes must be a Uint8Array\.$/);
    assertNothingQueued(tx);
    assert.equal(target.snapshot().objects.length, 1);
  }
});

test('V5 transactions reject meta that is not a plain object and entries that are not objects', () => {
  // On main, a Date, Map or Set meta committed {}, and a typed array or boxed
  // string meta committed its indexes as keys.
  const notPlain = [null, undefined, 'ab', ['source'], 7, false, new Date(0), new Map([['source', 'a.md']]), new Set(['a.md']), /a/u, new Uint8Array([1, 2]), new String('ab'), new Number(42), new (class Meta {})(), Object.create({ source: 'a.md' })];
  for (const meta of notPlain) {
    const tx = store().beginTransaction();
    assert.throws(() => tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta }), /^Error: V5 transaction object meta must be a plain object\.$/);
    assertNothingQueued(tx);
  }
  for (const object of [null, undefined, 'chunk', 5, [], Object.assign([], { kind: 'chunk', bytes: encoder.encode('x'), meta: {} })]) {
    const tx = store().beginTransaction();
    assert.throws(() => tx.addObject(object), /^Error: V5 transaction object must be an object\.$/);
    assertNothingQueued(tx);
  }
});

test('addObjects queues nothing when any entry is rejected', () => {
  const ok = { kind: 'chunk', bytes: encoder.encode('ok'), meta: {} };
  for (const bad of [{ kind: 'chunk', bytes: 'bad', meta: {} }, { kind: 'chunk', bytes: encoder.encode('bad'), meta: new Date(0) }, null]) {
    const tx = store().beginTransaction();
    assert.throws(() => tx.addObjects([ok, ok, bad]), /^Error: V5 transaction object/);
    assertNothingQueued(tx);
  }
  const tx = store().beginTransaction();
  tx.addObject(ok);
  assert.throws(() => tx.addObjects([ok, { kind: 'chunk', bytes: 'bad', meta: {} }]));
  assert.equal(tx.objects.length, 1);
  // The transaction stays usable after a rejected batch.
  tx.addObject({ kind: 'chunk', bytes: encoder.encode('later'), meta: {} });
  assert.equal(tx.objects.length, 2);
  assert.deepEqual(tx.commit().objects.map((object) => decoder.decode(object.bytes)).sort(), ['base', 'later', 'ok']);
});

test('addObjects queues a large valid batch', () => {
  // Spreading the copies into push passes one argument per entry; 200,000
  // entries threw RangeError: Maximum call stack size exceeded.
  const batch = Array.from({ length: 200_000 }, () => ({ kind: 'chunk', bytes: new Uint8Array(0), meta: {} }));
  const tx = store().beginTransaction();
  assert.equal(tx.addObjects(batch), tx);
  assert.equal(tx.objects.length, batch.length);
  tx.rollback();
});

test('V5 transactions copy the bytes and meta they checked, read once', () => {
  let bytesReads = 0;
  let metaReads = 0;
  const object = {
    kind: 'chunk',
    get bytes() {
      return bytesReads++ === 0 ? encoder.encode('hi') : '5';
    },
    get meta() {
      return metaReads++ === 0 ? { source: 'a.md' } : 'ab';
    },
  };
  const tx = store().beginTransaction();
  tx.addObject(object);
  assert.equal(bytesReads, 1);
  assert.equal(metaReads, 1);
  const committed = tx.commit().objects.find((entry) => decoder.decode(entry.bytes) === 'hi');
  assert.ok(committed);
  assert.deepEqual(committed.meta, { source: 'a.md' });
});

test('valid transaction objects commit exactly as before', () => {
  const target = store();
  const source = encoder.encode('framing|payload|framing');
  const view = source.subarray(8, 15);
  const tx = target.beginTransaction();
  const meta = { source: 'a.md' };
  const otherRealm = vm.runInNewContext("new Uint8Array([114, 101, 97, 108, 109])");
  assert.equal(otherRealm instanceof Uint8Array, false);
  tx.addObject({ kind: 'chunk', bytes: view, meta });
  tx.addObject({ kind: 'chunk', bytes: Buffer.from('buffer bytes'), meta: {} });
  tx.addObjects([
    { kind: 'chunk', bytes: otherRealm, meta: vm.runInNewContext("({ realm: 'other' })") },
    { kind: 'chunk', bytes: new Uint8Array(0), meta: Object.create(null) },
  ]);
  view[0] = 0;
  otherRealm[0] = 0;
  meta.source = 'changed.md';
  const snapshot = tx.commit();
  const texts = snapshot.objects.map((object) => decoder.decode(object.bytes)).sort();
  assert.deepEqual(texts, ['', 'base', 'buffer bytes', 'payload', 'realm']);
  const payload = snapshot.objects.find((object) => decoder.decode(object.bytes) === 'payload');
  assert.deepEqual(payload.meta, { source: 'a.md' });
  const direct = createKnowledgeImageV5({
    baseImage: store().snapshot(),
    actor: 'knolo-transaction',
    objects: [
      { kind: 'chunk', bytes: encoder.encode('payload'), meta: { source: 'a.md' } },
      { kind: 'chunk', bytes: encoder.encode('buffer bytes'), meta: {} },
      { kind: 'chunk', bytes: encoder.encode('realm'), meta: { realm: 'other' } },
      { kind: 'chunk', bytes: new Uint8Array(0), meta: {} },
    ],
  });
  assert.equal(snapshot.objectRoot, direct.objectRoot);
});

test('a closed transaction still reports that it is closed before checking entries', () => {
  const tx = store().beginTransaction();
  tx.rollback();
  assert.throws(() => tx.addObject({ kind: 'chunk', bytes: 'bad', meta: null }), /^Error: V5 transaction is closed\.$/);
  assert.throws(() => tx.addObjects([null]), /^Error: V5 transaction is closed\.$/);
  // An empty batch checks the transaction too; on main it returned without error.
  assert.throws(() => tx.addObjects([]), /^Error: V5 transaction is closed\.$/);
  const open = store().beginTransaction();
  assert.equal(open.addObjects([]), open);
  assert.equal(open.objects.length, 0);
  open.rollback();
});

const PLAIN_META_ERROR = /^Error: V5 transaction object meta must be a plain object\.$/;

function rejectMeta(meta) {
  const tx = store().beginTransaction();
  assert.throws(() => tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta }), PLAIN_META_ERROR);
  assertNothingQueued(tx);
}

// Object.create(proto) whose proto is null-prototyped, carries an own
// constructor: Object and an enumerable source, so { ...meta } drops source.
function forgedConstructorMeta() {
  const proto = Object.create(null);
  Object.defineProperty(proto, 'constructor', { value: Object });
  proto.source = 'policy.md';
  const meta = Object.create(proto);
  assert.equal(meta.source, 'policy.md');
  assert.deepEqual({ ...meta }, {});
  return meta;
}

test('V5 transactions reject meta whose inherited enumerable keys the copy would drop', () => {
  const inherited = Object.create(null);
  inherited.source = 'policy.md';
  const meta = Object.create(inherited);
  assert.equal(meta.source, 'policy.md');
  assert.deepEqual({ ...meta }, {});
  const symbol = Symbol('source');
  const symbolProto = { [symbol]: 'policy.md' };
  const inheritedSymbol = Object.create(symbolProto);
  const deeper = Object.create(null);
  deeper.source = 'policy.md';
  const twoLevels = Object.create(Object.create(deeper));
  const shadowed = Object.create(inherited);
  Object.defineProperty(shadowed, 'source', { value: 'own.md', enumerable: false });
  for (const value of [meta, forgedConstructorMeta(), inheritedSymbol, twoLevels, shadowed, Object.create({ source: 'a.md' })]) {
    rejectMeta(value);
  }
  const tx = store().beginTransaction();
  assert.throws(
    () => tx.addObjects([{ kind: 'chunk', bytes: encoder.encode('ok'), meta: {} }, { kind: 'chunk', bytes: encoder.encode('x'), meta: forgedConstructorMeta() }]),
    PLAIN_META_ERROR
  );
  assertNothingQueued(tx);
});

test('V5 transactions accept ordinary meta with a Symbol.toStringTag and never read it', () => {
  // At 5b559cf the toString check rejected these ordinary objects, which main accepted.
  const tagged = { source: 'policy.md' };
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Metadata' });
  const taggedNull = Object.assign(Object.create(null), { source: 'null.md' });
  Object.defineProperty(taggedNull, Symbol.toStringTag, { value: 'Metadata' });
  let tagReads = 0;
  const getterTag = { source: 'getter.md' };
  Object.defineProperty(getterTag, Symbol.toStringTag, {
    get() {
      tagReads += 1;
      throw new Error('Unexpected getter execution');
    },
  });
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes: encoder.encode('tagged'), meta: tagged });
  tx.addObjects([
    { kind: 'chunk', bytes: encoder.encode('tagged null'), meta: taggedNull },
    { kind: 'chunk', bytes: encoder.encode('getter tag'), meta: getterTag },
  ]);
  assert.equal(tagReads, 0);
  const committed = tx.commit().objects;
  const metaOf = (text) => committed.find((object) => decoder.decode(object.bytes) === text).meta;
  assert.equal(metaOf('tagged').source, 'policy.md');
  assert.equal(metaOf('tagged null').source, 'null.md');
  assert.equal(metaOf('getter tag').source, 'getter.md');
});

test('V5 transactions accept meta whose prototype adds no enumerable key', () => {
  // Object.create(Object.create(null)), a custom prototype without enumerable
  // keys, and Math, JSON, Reflect, Atomics and Intl copy to the same enumerable
  // keys they have, so nothing is lost.
  const custom = Object.create(null);
  Object.defineProperty(custom, 'hidden', { value: 1 });
  const metas = [Object.create(Object.create(null)), Object.create(custom), Object.create(Object.prototype), Math, JSON, Reflect, Atomics, Intl, vm.runInNewContext('Math')];
  const tx = store().beginTransaction();
  metas.forEach((meta, index) => {
    meta.own = 'own' + index;
    assert.deepEqual(Object.keys({ ...meta }), ['own']);
    tx.addObject({ kind: 'chunk', bytes: encoder.encode('m' + index), meta });
  });
  const committed = tx.commit().objects;
  metas.forEach((meta, index) => {
    const object = committed.find((entry) => decoder.decode(entry.bytes) === 'm' + index);
    assert.deepEqual(Object.keys(object.meta), ['own']);
    assert.equal(object.meta.own, 'own' + index);
  });
});

test('V5 transactions reject meta whose prototype traps throw', () => {
  const throwingProto = new Proxy({}, {
    getPrototypeOf() {
      throw new Error('prototype trap');
    },
  });
  rejectMeta(Object.create(throwingProto));
  const throwingKeys = new Proxy(Object.create(null), {
    ownKeys() {
      throw new Error('ownKeys trap');
    },
  });
  rejectMeta(Object.create(throwingKeys));
});
