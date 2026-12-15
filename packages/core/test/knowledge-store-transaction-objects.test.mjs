import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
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
  assert.throws(
    () => tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(String(error), PLAIN_META_ERROR);
      // A rejection that no trap or getter caused carries no cause.
      assert.equal(Object.hasOwn(error, 'cause'), false);
      return true;
    }
  );
  assertNothingQueued(tx);
}

function committedMeta(meta, text = 'x') {
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes: encoder.encode(text), meta });
  return tx.commit().objects.find((object) => decoder.decode(object.bytes) === text).meta;
}

test('a meta inheriting source from a null-prototyped object is rejected', () => {
  const inherited = Object.create(null);
  inherited.source = 'policy.md';
  const meta = Object.create(inherited);
  assert.equal(meta.source, 'policy.md');
  assert.deepEqual({ ...meta }, {});
  rejectMeta(meta);
});

test('a meta inheriting source from a null-prototyped object with its own constructor: Object is rejected', () => {
  const proto = Object.create(null);
  Object.defineProperty(proto, 'constructor', { value: Object });
  proto.source = 'policy.md';
  const meta = Object.create(proto);
  assert.deepEqual({ ...meta }, {});
  rejectMeta(meta);
});

test('a batch whose last entry inherits source from a forged null-proto prototype with constructor: Object queues nothing', () => {
  const proto = Object.create(null);
  Object.defineProperty(proto, 'constructor', { value: Object });
  proto.source = 'policy.md';
  const meta = Object.create(proto);
  const tx = store().beginTransaction();
  assert.throws(() => tx.addObjects([{ kind: 'chunk', bytes: encoder.encode('ok'), meta: {} }, { kind: 'chunk', bytes: encoder.encode('x'), meta }]), PLAIN_META_ERROR);
  assertNothingQueued(tx);
});

test('a Date meta is rejected', () => {
  rejectMeta(new Date(0));
});

test('a Map meta is rejected', () => {
  rejectMeta(new Map([['source', 'a.md']]));
});

test('a class instance meta is rejected', () => {
  rejectMeta(new (class Meta {
    source = 'a.md';
  })());
});

test('an ordinary meta with a Symbol.toStringTag value is accepted', () => {
  const tagged = { source: 'policy.md' };
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Metadata' });
  assert.equal(committedMeta(tagged).source, 'policy.md');
});

test('a null-prototype meta with a Symbol.toStringTag value is accepted', () => {
  const tagged = Object.assign(Object.create(null), { source: 'null.md' });
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Metadata' });
  assert.equal(committedMeta(tagged).source, 'null.md');
});

test('a Symbol.toStringTag getter on an ordinary meta is never called', () => {
  let tagReads = 0;
  const meta = { source: 'getter.md' };
  Object.defineProperty(meta, Symbol.toStringTag, {
    get() {
      tagReads += 1;
      throw new Error('Unexpected getter execution');
    },
  });
  assert.equal(committedMeta(meta).source, 'getter.md');
  assert.equal(tagReads, 0);
});

test('a meta whose Proxy prototype reports itself as its prototype is rejected promptly', () => {
  // Run in a child process with a time limit, so a non-terminating check fails
  // the test instead of hanging the suite.
  const child = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict';
      const { KnowledgeImageStoreV5, createKnowledgeImageV5 } = await import(${JSON.stringify(new URL('../dist/index.js', import.meta.url).href)});
      const store = new KnowledgeImageStoreV5(createKnowledgeImageV5({ actor: 'child', sequence: 1, objects: [] }));
      const proto = new Proxy(Object.create(null), { getPrototypeOf() { return proto; } });
      const meta = Object.create(proto);
      const tx = store.beginTransaction();
      assert.throws(() => tx.addObject({ kind: 'chunk', bytes: new Uint8Array([1]), meta }), /^Error: V5 transaction object meta must be a plain object\\.$/);
      assert.equal(tx.objects.length, 0);
      console.log('rejected');
      `,
    ],
    { timeout: 10_000, encoding: 'utf8' }
  );
  assert.equal(child.signal, null, 'child process was killed, probably by the time limit');
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /rejected/);
});

test('a meta Proxy whose ownKeys trap throws during the copy gives the plain-object error', () => {
  const cause = new Error('ownKeys trap');
  const meta = new Proxy({ source: 'a.md' }, {
    ownKeys() {
      throw cause;
    },
  });
  rejectMetaWithCause(meta, cause);
});

test('a meta Proxy whose get trap throws during the copy gives the plain-object error', () => {
  const cause = new Error('get trap');
  const meta = new Proxy({ source: 'a.md' }, {
    get() {
      throw cause;
    },
  });
  rejectMetaWithCause(meta, cause);
});

test('a null-prototype meta is accepted', () => {
  const meta = Object.assign(Object.create(null), { source: 'null.md' });
  assert.deepEqual(committedMeta(meta), { source: 'null.md' });
});

// Errors thrown while the meta is checked or copied are reported as the
// plain-object error, and the thrown value is kept as its cause.
function rejectMetaWithCause(meta, cause) {
  const tx = store().beginTransaction();
  assert.throws(
    () => tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^V5 transaction object meta must be a plain object\.$/);
      assert.equal(Object.hasOwn(error, 'cause'), true);
      assert.equal(error.cause, cause);
      return true;
    }
  );
  assertNothingQueued(tx);
}

test('a plain meta from another realm is accepted', () => {
  // Its prototype is the Object.prototype of that realm, whose own prototype is null.
  const meta = vm.runInNewContext("({ source: 'vm.md' })");
  assert.equal(Object.getPrototypeOf(meta) === Object.prototype, false);
  assert.deepEqual(committedMeta(meta), { source: 'vm.md' });
});

test('a null-prototype meta from another realm is accepted', () => {
  const meta = vm.runInNewContext("Object.assign(Object.create(null), { source: 'vm-null.md' })");
  assert.equal(Object.getPrototypeOf(meta), null);
  assert.deepEqual(committedMeta(meta), { source: 'vm-null.md' });
});

test('a meta whose custom null-prototype prototype has no enumerable key is accepted', () => {
  const meta = Object.create(Object.create(null));
  meta.own = 'own.md';
  assert.deepEqual(committedMeta(meta), { own: 'own.md' });
});

test('a meta whose prototype is a null-prototype object with only a non-enumerable key is accepted', () => {
  const proto = Object.create(null);
  Object.defineProperty(proto, 'hidden', { value: 'policy.md' });
  assert.deepEqual(committedMeta(Object.create(proto)), {});
});

test('a meta whose custom prototype is two levels above null is rejected', () => {
  rejectMeta(Object.create(Object.create(Object.create(null))));
});

test('a meta inheriting an enumerable symbol from a null-prototyped object is rejected', () => {
  const proto = Object.create(null);
  proto[Symbol.for('source')] = 'policy.md';
  rejectMeta(Object.create(proto));
});

test('a meta Proxy whose getOwnPropertyDescriptor trap throws during the copy gives the plain-object error', () => {
  const cause = new Error('descriptor trap');
  const meta = new Proxy({ source: 'a.md' }, {
    getOwnPropertyDescriptor() {
      throw cause;
    },
  });
  rejectMetaWithCause(meta, cause);
});

test('a meta Proxy prototype whose ownKeys trap throws during the check gives the plain-object error', () => {
  const cause = new Error('prototype ownKeys trap');
  const proto = new Proxy(Object.create(null), {
    ownKeys() {
      throw cause;
    },
  });
  rejectMetaWithCause(Object.create(proto), cause);
});

test('a meta Proxy prototype whose getOwnPropertyDescriptor trap throws during the check gives the plain-object error', () => {
  const cause = new Error('prototype descriptor trap');
  const target = Object.create(null);
  target.source = 'policy.md';
  const proto = new Proxy(target, {
    getOwnPropertyDescriptor() {
      throw cause;
    },
  });
  rejectMetaWithCause(Object.create(proto), cause);
});

test('the error of a meta Proxy whose getPrototypeOf trap throws keeps that error as its cause', () => {
  const cause = new Error('getPrototypeOf trap');
  const meta = new Proxy({ source: 'a.md' }, {
    getPrototypeOf() {
      throw cause;
    },
  });
  rejectMetaWithCause(meta, cause);
});

test('the error of a meta whose enumerable getter throws keeps that error as its cause', () => {
  const cause = new Error('getter');
  const meta = {
    get source() {
      throw cause;
    },
  };
  rejectMetaWithCause(meta, cause);
});

test('a batch whose last entry has a meta Proxy that throws during the copy queues nothing', () => {
  const meta = new Proxy({ source: 'a.md' }, {
    ownKeys() {
      throw new Error('ownKeys trap');
    },
  });
  const tx = store().beginTransaction();
  assert.throws(() => tx.addObjects([{ kind: 'chunk', bytes: encoder.encode('ok'), meta: {} }, { kind: 'chunk', bytes: encoder.encode('x'), meta }]), PLAIN_META_ERROR);
  assertNothingQueued(tx);
});

test('an enumerable meta getter cannot change the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const meta = {
    get source() {
      bytes[0] = 90;
      return 'policy.md';
    },
  };
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta });
  assert.deepEqual(Array.from(tx.objects[0].bytes), [65, 66, 67]);
  const committed = tx.commit().objects.find((object) => decoder.decode(object.bytes) !== 'base');
  assert.deepEqual(Array.from(committed.bytes), [65, 66, 67]);
  assert.equal(committed.meta.source, 'policy.md');
});

test('an enumerable meta getter cannot detach the buffer of the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const meta = {
    get source() {
      structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
      return 'policy.md';
    },
  };
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta });
  assert.equal(bytes.byteLength, 0);
  assert.deepEqual(Array.from(tx.objects[0].bytes), [65, 66, 67]);
});

test('addObjects copies the bytes before an enumerable meta getter of the same entry runs', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const meta = {
    get source() {
      bytes[0] = 90;
      return 'policy.md';
    },
  };
  const tx = store().beginTransaction();
  tx.addObjects([{ kind: 'chunk', bytes: encoder.encode('ok'), meta: {} }, { kind: 'chunk', bytes, meta }]);
  assert.deepEqual(Array.from(tx.objects[1].bytes), [65, 66, 67]);
  tx.rollback();
});

test('a Date meta rejection carries no cause', () => {
  rejectMeta(new Date(0));
});

test('a meta whose custom prototype is two levels above null is rejected without a cause', () => {
  const tx = store().beginTransaction();
  let caught;
  try {
    tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta: Object.create(Object.create(Object.create(null))) });
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof Error);
  assert.equal(caught.message, 'V5 transaction object meta must be a plain object.');
  assert.equal(Object.hasOwn(caught, 'cause'), false);
  assertNothingQueued(tx);
});

test('a meta Proxy trap that throws undefined keeps undefined as an own cause', () => {
  const meta = new Proxy({ source: 'a.md' }, {
    getPrototypeOf() {
      throw undefined;
    },
  });
  rejectMetaWithCause(meta, undefined);
});

test('the cause of a wrapped meta error has the ES2022 descriptor', () => {
  const meta = new Proxy({ source: 'a.md' }, {
    ownKeys() {
      throw new Error('ownKeys trap');
    },
  });
  const tx = store().beginTransaction();
  let caught;
  try {
    tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta });
  } catch (error) {
    caught = error;
  }
  const descriptor = Object.getOwnPropertyDescriptor(caught, 'cause');
  assert.deepEqual(
    { writable: descriptor.writable, enumerable: descriptor.enumerable, configurable: descriptor.configurable },
    { writable: true, enumerable: false, configurable: true }
  );
});

function queuedBytes(tx, index = 0) {
  return Array.from(tx.objects[index].bytes);
}

test('a meta getPrototypeOf trap cannot change the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const meta = new Proxy({ source: 'policy.md' }, {
    getPrototypeOf(target) {
      bytes[0] = 90;
      return Reflect.getPrototypeOf(target);
    },
  });
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta });
  assert.equal(bytes[0], 90);
  assert.deepEqual(queuedBytes(tx), [65, 66, 67]);
  const committed = tx.commit().objects.find((object) => decoder.decode(object.bytes) !== 'base');
  assert.deepEqual(Array.from(committed.bytes), [65, 66, 67]);
});

test('an ownKeys trap on the meta prototype cannot change the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const proto = new Proxy(Object.create(null), {
    ownKeys(target) {
      bytes[0] = 90;
      return Reflect.ownKeys(target);
    },
  });
  const meta = Object.create(proto);
  meta.source = 'policy.md';
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta });
  assert.equal(bytes[0], 90);
  assert.deepEqual(queuedBytes(tx), [65, 66, 67]);
});

test('a getOwnPropertyDescriptor trap on the meta prototype cannot change the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const target = Object.create(null);
  Object.defineProperty(target, 'hidden', { value: 1 });
  const proto = new Proxy(target, {
    getOwnPropertyDescriptor(t, key) {
      bytes[0] = 90;
      return Reflect.getOwnPropertyDescriptor(t, key);
    },
  });
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta: Object.create(proto) });
  assert.equal(bytes[0], 90);
  assert.deepEqual(queuedBytes(tx), [65, 66, 67]);
});

test('an ownKeys trap on the meta prototype cannot detach the buffer of the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const proto = new Proxy(Object.create(null), {
    ownKeys(target) {
      structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
      return Reflect.ownKeys(target);
    },
  });
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta: Object.create(proto) });
  assert.equal(bytes.byteLength, 0);
  assert.deepEqual(queuedBytes(tx), [65, 66, 67]);
});

test('a meta getPrototypeOf trap cannot detach the buffer of the bytes that get committed', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const meta = new Proxy({ source: 'policy.md' }, {
    getPrototypeOf(target) {
      structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
      return Reflect.getPrototypeOf(target);
    },
  });
  const tx = store().beginTransaction();
  tx.addObject({ kind: 'chunk', bytes, meta });
  assert.equal(bytes.byteLength, 0);
  assert.deepEqual(queuedBytes(tx), [65, 66, 67]);
});

test('addObjects copies the bytes before a prototype trap of the same entry runs', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  const proto = new Proxy(Object.create(null), {
    ownKeys(target) {
      bytes[0] = 90;
      return Reflect.ownKeys(target);
    },
  });
  const tx = store().beginTransaction();
  tx.addObjects([{ kind: 'chunk', bytes: encoder.encode('ok'), meta: {} }, { kind: 'chunk', bytes, meta: Object.create(proto) }]);
  assert.equal(bytes[0], 90);
  assert.deepEqual(queuedBytes(tx, 1), [65, 66, 67]);
  tx.rollback();
});

test('a Uint8Array that is already detached fails with the copy error before an invalid meta is checked', () => {
  const bytes = new Uint8Array([65, 66, 67]);
  structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
  const tx = store().beginTransaction();
  assert.throws(() => tx.addObject({ kind: 'chunk', bytes, meta: new Date(0) }), TypeError);
  assertNothingQueued(tx);
});
