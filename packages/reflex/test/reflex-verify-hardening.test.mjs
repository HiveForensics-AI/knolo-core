import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5, openKnowledgeImageV5 } from '@knolo/core';
import { buildReflexImageV1, verifyReflexImageV1 } from '../dist/index.js';

function buildSampleReflexBytes() {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  return built.image.bytes;
}

function buildRichSampleReflexBytes() {
  const built = buildReflexImageV1({
    namespace: 'support',
    sources: [{ bytes: new TextEncoder().encode('Never request a password.') }],
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.account-recovery',
        scope: { namespace: 'support', locale: 'en' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: {
          steps: ['Identify the provider.'],
          mustNot: ['Request a password.'],
        },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.account-recovery.default',
        namespace: 'support',
        atomKeys: ['support.account-recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  return built.image.bytes;
}

function nullProtoDesc(fields) {
  return Object.assign(Object.create(null), fields);
}

test('verifyReflexImageV1 rejects getter and setter accessors on limits without invoking them', () => {
  const bytes = buildSampleReflexBytes();

  let getterCalls = 0;
  const withGetter = Object.defineProperty({}, 'maxObjects', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 100;
    },
  });
  assert.throws(
    () => verifyReflexImageV1(bytes, withGetter),
    /Reflex verification limit maxObjects must be a data property/
  );
  assert.equal(getterCalls, 0);

  const withSetterOnly = Object.defineProperty({}, 'maxAtoms', {
    enumerable: true,
    set() {
      throw new Error('setter should not be invoked');
    },
  });
  assert.throws(
    () => verifyReflexImageV1(bytes, withSetterOnly),
    /Reflex verification limit maxAtoms must be a data property/
  );

  let nonEnumGetterCalls = 0;
  const withNonEnumGetter = Object.defineProperty({}, 'maxBundles', {
    enumerable: false,
    get() {
      nonEnumGetterCalls += 1;
      return 10;
    },
  });
  assert.throws(
    () => verifyReflexImageV1(bytes, withNonEnumGetter),
    /Reflex verification limit maxBundles must be a data property/
  );
  assert.equal(nonEnumGetterCalls, 0);

  const withNonEnumUnknown = Object.defineProperty({}, 'unknownHidden', {
    enumerable: false,
    value: 1,
  });
  assert.throws(
    () => verifyReflexImageV1(bytes, withNonEnumUnknown),
    /Unknown Reflex verification limit: unknownHidden/
  );
});

test('verifyReflexImageV1 resists Object.prototype.get/set/value pollution during descriptor checks', () => {
  const bytes = buildSampleReflexBytes();
  const proto = Object.prototype;
  const origGet = Object.getOwnPropertyDescriptor(proto, 'get');
  const origSet = Object.getOwnPropertyDescriptor(proto, 'set');
  const origValue = Object.getOwnPropertyDescriptor(proto, 'value');

  try {
    Object.defineProperty(
      proto,
      'get',
      nullProtoDesc({ configurable: true, writable: true, value: () => 999 })
    );
    Object.defineProperty(
      proto,
      'set',
      nullProtoDesc({ configurable: true, writable: true, value: () => {} })
    );
    Object.defineProperty(
      proto,
      'value',
      nullProtoDesc({ configurable: true, writable: true, value: 0 })
    );

    // Limits snapshot must not treat data properties as accessors or inherit
    // Object.prototype.value when get/set/value are polluted.
    assert.throws(
      () => verifyReflexImageV1(bytes, { maxObjects: -1 }),
      /non-negative safe integer/
    );
    // Valid limits must pass local limits validation under get/set/value pollution
    // and fail specifically in V5 container mounting on the invalid 4-byte image.
    assert.throws(
      () =>
        verifyReflexImageV1(new Uint8Array([1, 2, 3, 4]), {
          maxObjects: 10,
          maxAtoms: 0,
          maxBundles: 0,
          maxProjections: 0,
          maxObjectBytes: 4096,
        }),
      /Knolo V5|knowledge image|magic|header|too short|invalid/i
    );

    // Clear get/set so @knolo/core's CBOR Object.defineProperty can run, and
    // verify full end-to-end verification under Object.prototype.value = 0.
    delete proto.get;
    delete proto.set;
    const verified = verifyReflexImageV1(bytes, {});
    assert.equal(verified.valid, true);
    assert.equal(verified.objects, 1);
  } finally {
    if (origGet) Object.defineProperty(proto, 'get', nullProtoDesc(origGet));
    else delete proto.get;
    if (origSet) Object.defineProperty(proto, 'set', nullProtoDesc(origSet));
    else delete proto.set;
    if (origValue)
      Object.defineProperty(proto, 'value', nullProtoDesc(origValue));
    else delete proto.value;
  }
});

test('verifyReflexImageV1 resists Object.prototype.reflex_role/reflex_schema/reflex_namespace pollution', () => {
  const validBytes = buildSampleReflexBytes();
  const baseImage = openKnowledgeImageV5(validBytes).materialize();
  // Add an ordinary non-reflex object with no reflex_role metadata.
  const withExtra = createKnowledgeImageV5({
    objects: [
      ...baseImage.objects.map((o) => ({
        kind: o.kind,
        bytes: o.bytes,
        meta: o.meta,
      })),
      {
        kind: 'metadata',
        bytes: new Uint8Array([0xa0]),
        meta: { custom_tag: 'benign' },
      },
    ],
  });

  const proto = Object.prototype;
  const origRole = Object.getOwnPropertyDescriptor(proto, 'reflex_role');
  const origSchema = Object.getOwnPropertyDescriptor(proto, 'reflex_schema');
  const origNs = Object.getOwnPropertyDescriptor(proto, 'reflex_namespace');

  try {
    Object.defineProperty(proto, 'reflex_role', {
      configurable: true,
      writable: true,
      value: 'atom',
    });
    Object.defineProperty(proto, 'reflex_schema', {
      configurable: true,
      writable: true,
      value: 'polluted-schema',
    });
    Object.defineProperty(proto, 'reflex_namespace', {
      configurable: true,
      writable: true,
      value: '   ',
    });

    // Must not misclassify the extra object as an undeclared atom or manifest.
    const verified = verifyReflexImageV1(withExtra.bytes);
    assert.equal(verified.valid, true);
    assert.equal(verified.objects, 2);

    // Even if polluted to 'manifest', must still see exactly one real manifest.
    Object.defineProperty(proto, 'reflex_role', {
      configurable: true,
      writable: true,
      value: 'manifest',
    });
    const verifiedAgain = verifyReflexImageV1(withExtra.bytes);
    assert.equal(verifiedAgain.valid, true);

    // Independent fixtures omitting reflex_schema and reflex_namespace on the
    // manifest object so inherited Object.prototype values are actually exposed
    // (not shadowed by own metadata keys).
    const manifestObj = baseImage.objects.find(
      (o) => o.meta?.reflex_role === 'manifest'
    );
    assert.ok(manifestObj);
    const metaWithoutSchema = { ...manifestObj.meta };
    delete metaWithoutSchema.reflex_schema;
    const withoutSchema = createKnowledgeImageV5({
      objects: [
        {
          kind: manifestObj.kind,
          bytes: manifestObj.bytes,
          meta: metaWithoutSchema,
        },
      ],
    });
    assert.equal(verifyReflexImageV1(withoutSchema.bytes).valid, true);

    const metaWithoutNs = { ...manifestObj.meta };
    delete metaWithoutNs.reflex_namespace;
    const withoutNs = createKnowledgeImageV5({
      objects: [
        {
          kind: manifestObj.kind,
          bytes: manifestObj.bytes,
          meta: metaWithoutNs,
        },
      ],
    });
    assert.equal(verifyReflexImageV1(withoutNs.bytes).valid, true);

    // Positive controls: the same malformed values as own manifest metadata MUST fail.
    const badOwnSchema = createKnowledgeImageV5({
      objects: [
        {
          kind: manifestObj.kind,
          bytes: manifestObj.bytes,
          meta: { ...manifestObj.meta, reflex_schema: 'polluted-schema' },
        },
      ],
    });
    assert.throws(
      () => verifyReflexImageV1(badOwnSchema.bytes),
      /Reflex manifest schema metadata mismatch/
    );

    const badOwnNs = createKnowledgeImageV5({
      objects: [
        {
          kind: manifestObj.kind,
          bytes: manifestObj.bytes,
          meta: { ...manifestObj.meta, reflex_namespace: '   ' },
        },
      ],
    });
    assert.throws(
      () => verifyReflexImageV1(badOwnNs.bytes),
      /Reflex manifest namespace metadata is invalid/
    );
  } finally {
    if (origRole) Object.defineProperty(proto, 'reflex_role', origRole);
    else delete proto.reflex_role;
    if (origSchema) Object.defineProperty(proto, 'reflex_schema', origSchema);
    else delete proto.reflex_schema;
    if (origNs) Object.defineProperty(proto, 'reflex_namespace', origNs);
    else delete proto.reflex_namespace;
  }
});

test('verifyReflexImageV1 rejects revoked Proxies, throwing Proxies, symbol-spoofed built-ins, and cross-realm built-ins', () => {
  const bytes = buildSampleReflexBytes();

  const revokedLimits = Proxy.revocable({}, {});
  revokedLimits.revoke();
  assert.throws(
    () => verifyReflexImageV1(bytes, revokedLimits.proxy),
    /Invalid Reflex verification limits/
  );

  const throwingOwnKeysProxy = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('trap boom');
      },
    }
  );
  assert.throws(
    () => verifyReflexImageV1(bytes, throwingOwnKeysProxy),
    /Invalid Reflex verification limits/
  );

  const throwingDescProxy = new Proxy(
    { maxObjects: 10 },
    {
      getOwnPropertyDescriptor() {
        throw new Error('desc trap boom');
      },
    }
  );
  assert.throws(
    () => verifyReflexImageV1(bytes, throwingDescProxy),
    /Invalid Reflex verification limits/
  );

  const spoofedDate = new Date();
  Object.defineProperty(spoofedDate, Symbol.toStringTag, { value: 'Object' });
  const spoofedWeakMap = new WeakMap();
  Object.defineProperty(spoofedWeakMap, Symbol.toStringTag, {
    value: 'Object',
  });
  const spoofedPromise = Promise.resolve(1);
  Object.defineProperty(spoofedPromise, Symbol.toStringTag, {
    value: 'Object',
  });
  const crossRealmDate = vm.runInNewContext(
    'const d = new Date(); Object.defineProperty(d, Symbol.toStringTag, { value: "Object" }); d'
  );
  const crossRealmMap = vm.runInNewContext('new Map()');
  const crossRealmWeakSet = vm.runInNewContext('new WeakSet()');

  for (const badLimits of [
    spoofedDate,
    spoofedWeakMap,
    spoofedPromise,
    crossRealmDate,
    crossRealmMap,
    crossRealmWeakSet,
    new WeakMap(),
    new WeakSet(),
    Promise.resolve(),
    () => {},
    'limits',
    42,
    true,
    [],
    { [Symbol('extra')]: 1 },
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, badLimits),
      /Invalid Reflex verification limits/
    );
  }
});

test('verifyReflexImageV1 rejects revoked or proxied binary inputs and resists tampered Uint8Array own getters', () => {
  const bytes = buildSampleReflexBytes();

  const revokedInput = Proxy.revocable(bytes, {});
  revokedInput.revoke();
  assert.throws(
    () => verifyReflexImageV1(revokedInput.proxy),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );

  const proxiedInput = new Proxy(bytes, {});
  assert.throws(
    () => verifyReflexImageV1(proxiedInput),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );

  // Tampered own getters on a real Uint8Array must be bypassed via internal slots.
  const copy = new Uint8Array(bytes);
  Object.defineProperty(copy, 'buffer', {
    get() {
      throw new Error('tampered buffer getter');
    },
  });
  Object.defineProperty(copy, 'byteLength', {
    get() {
      throw new Error('tampered byteLength getter');
    },
  });
  Object.defineProperty(copy, 'byteOffset', {
    get() {
      throw new Error('tampered byteOffset getter');
    },
  });
  const verified = verifyReflexImageV1(copy);
  assert.equal(verified.valid, true);

  // SharedArrayBuffer input is snapshotted and verified cleanly.
  if (typeof SharedArrayBuffer === 'function') {
    const sab = new SharedArrayBuffer(bytes.byteLength);
    new Uint8Array(sab).set(bytes);
    assert.equal(verifyReflexImageV1(sab).valid, true);
  }
});

test('verifyReflexImageV1 rejects -0, NaN, Infinity, negative, non-integer, and unsafe integer limits while preserving 0 semantics', () => {
  const bytes = buildSampleReflexBytes();

  for (const badValue of [
    -0,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    '10',
    null,
    true,
    10n,
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, { maxObjects: badValue }),
      /non-negative safe integer/
    );
  }

  // Zero bounds remain valid and fail closed when exceeded.
  assert.throws(
    () => verifyReflexImageV1(bytes, { maxObjects: 0 }),
    /Reflex object limit exceeded/
  );
  assert.throws(
    () => verifyReflexImageV1(bytes, { maxObjectBytes: 0 }),
    /Reflex object byte limit exceeded/
  );
  assert.equal(
    verifyReflexImageV1(bytes, {
      maxObjects: 1,
      maxAtoms: 0,
      maxBundles: 0,
      maxProjections: 0,
      maxObjectBytes: 4096,
    }).valid,
    true
  );
});

test('verifyReflexImageV1 enforces maxObjectBytes before decoding oversized invalid CBOR payloads', () => {
  const oversizedInvalidCbor = new Uint8Array(256);
  oversizedInvalidCbor.fill(0xff);
  const crafted = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: oversizedInvalidCbor,
        meta: { reflex_role: 'manifest' },
      },
    ],
  });
  assert.throws(
    () => verifyReflexImageV1(crafted.bytes, { maxObjectBytes: 64 }),
    /Reflex object byte limit exceeded/
  );
});

test('verifyReflexImageV1 accepts null-prototype limits and Uint8Array subarrays with non-zero byteOffset', () => {
  const bytes = buildSampleReflexBytes();
  const padded = new Uint8Array(bytes.byteLength + 16);
  padded.set(bytes, 8);
  const slice = padded.subarray(8, 8 + bytes.byteLength);

  const nullProtoLimits = Object.assign(Object.create(null), {
    maxObjects: 2,
    maxAtoms: 0,
    maxBundles: 0,
    maxProjections: 0,
    maxObjectBytes: 4096,
  });

  const verified = verifyReflexImageV1(slice, nullProtoLimits);
  assert.equal(verified.valid, true);
  assert.equal(verified.objects, 1);
});

test('verifyReflexImageV1 ignores inherited limits on custom prototypes such as Object.create({ maxObjects: 0 })', () => {
  const bytes = buildSampleReflexBytes();
  const inheritedLimits = Object.create({ maxObjects: 0 });
  const verified = verifyReflexImageV1(bytes, inheritedLimits);
  assert.equal(verified.valid, true);
  assert.equal(verified.objects, 1);
});

test('verifyReflexImageV1 rejects detached ArrayBuffer and Uint8Array backed by a detached buffer', () => {
  const bytes = buildSampleReflexBytes();
  const detachedAb = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(detachedAb).set(bytes);
  const detachedView = new Uint8Array(detachedAb);
  structuredClone(detachedAb, { transfer: [detachedAb] });

  assert.throws(
    () => verifyReflexImageV1(detachedAb),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );
  assert.throws(
    () => verifyReflexImageV1(detachedView),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );
});

test('verifyReflexImageV1 rejects own and inherited Symbol.toStringTag getters on limits without invoking them', () => {
  const bytes = buildSampleReflexBytes();

  let ownGetterCalls = 0;
  const withOwnTagGetter = Object.defineProperty({}, Symbol.toStringTag, {
    configurable: true,
    get() {
      ownGetterCalls += 1;
      return 'Object';
    },
  });
  assert.throws(
    () => verifyReflexImageV1(bytes, withOwnTagGetter),
    /Invalid Reflex verification limits/
  );
  assert.equal(ownGetterCalls, 0);

  let protoGetterCalls = 0;
  const tagProto = Object.defineProperty({}, Symbol.toStringTag, {
    configurable: true,
    get() {
      protoGetterCalls += 1;
      return 'Object';
    },
  });
  const withInheritedTagGetter = Object.create(tagProto);
  assert.throws(
    () => verifyReflexImageV1(bytes, withInheritedTagGetter),
    /Invalid Reflex verification limits/
  );
  assert.equal(protoGetterCalls, 0);
});

test('verifyReflexImageV1 rejects cross-realm and prototype-mutated Promises and Errors as limits', () => {
  const bytes = buildSampleReflexBytes();

  const crossRealmPromise = vm.runInNewContext('Promise.resolve(1)');
  const reprotoPromise = Object.setPrototypeOf(
    Promise.resolve(1),
    Object.prototype
  );
  const crossRealmReprotoPromise = vm.runInNewContext(
    'Object.setPrototypeOf(Promise.resolve(1), Object.prototype)'
  );
  const crossRealmReprotoError = vm.runInNewContext(
    'const e = new Error("x"); delete e.stack; Object.setPrototypeOf(e, Object.prototype); e'
  );

  for (const badLimits of [
    crossRealmPromise,
    reprotoPromise,
    crossRealmReprotoPromise,
    crossRealmReprotoError,
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, badLimits),
      /Invalid Reflex verification limits/
    );
  }
});

test('verifyReflexImageV1 resists Array.prototype[Symbol.iterator], Set.prototype.add, and Array.prototype.push pollution', () => {
  const bytes = buildRichSampleReflexBytes();
  const origArrayIterator = Object.getOwnPropertyDescriptor(
    Array.prototype,
    Symbol.iterator
  );
  const origSetAdd = Object.getOwnPropertyDescriptor(Set.prototype, 'add');
  const origArrayPush = Object.getOwnPropertyDescriptor(
    Array.prototype,
    'push'
  );
  const origIteratorFn = origArrayIterator.value;
  const origSetAddFn = origSetAdd.value;
  const origPushFn = origArrayPush.value;

  // Local-to-verify.ts detector with a positive control confirming V8 stack
  // frame format matches before running the verification under pollution.
  const stackMatchesFile = (stack, suffix) => {
    const frames = (stack ?? '').split('\n');
    const caller = frames[3] ?? '';
    const grandCaller = frames[4] ?? '';
    return (
      caller.includes(suffix) ||
      (caller.includes('<anonymous>') && grandCaller.includes(suffix))
    );
  };
  const detectorControl = (() => {
    const inner = () =>
      stackMatchesFile(new Error().stack, 'reflex-verify-hardening.test.mjs');
    const wrapper = () => inner();
    return wrapper();
  })();
  assert.equal(
    detectorControl,
    true,
    'positive control: stack frame detector must match the expected frame depth'
  );
  const isCalledFromVerify = () =>
    stackMatchesFile(new Error().stack, 'packages/reflex/dist/verify.js');

  let verifyIteratorCalls = 0;
  let verifySetAddCalls = 0;
  let verifyPushCalls = 0;

  try {
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      configurable: true,
      writable: true,
      value(...args) {
        if (isCalledFromVerify()) {
          verifyIteratorCalls += 1;
          throw new Error(
            'polluted Array.prototype[Symbol.iterator] called from verify.js'
          );
        }
        return Reflect.apply(origIteratorFn, this, args);
      },
    });
    Object.defineProperty(Set.prototype, 'add', {
      configurable: true,
      writable: true,
      value(...args) {
        if (isCalledFromVerify()) {
          verifySetAddCalls += 1;
          throw new Error('polluted Set.prototype.add called from verify.js');
        }
        return Reflect.apply(origSetAddFn, this, args);
      },
    });
    Object.defineProperty(Array.prototype, 'push', {
      configurable: true,
      writable: true,
      value(...args) {
        if (isCalledFromVerify()) {
          verifyPushCalls += 1;
          throw new Error(
            'polluted Array.prototype.push called from verify.js'
          );
        }
        return Reflect.apply(origPushFn, this, args);
      },
    });

    const verified = verifyReflexImageV1(bytes);
    assert.equal(verified.valid, true);
    assert.ok(verified.objects >= 4);
    assert.equal(verified.atoms, 1);
    assert.equal(verified.bundles, 1);
    assert.equal(verified.projections, 1);
    assert.equal(verifyIteratorCalls, 0);
    assert.equal(verifySetAddCalls, 0);
    assert.equal(verifyPushCalls, 0);
  } finally {
    if (origArrayIterator) {
      Object.defineProperty(
        Array.prototype,
        Symbol.iterator,
        origArrayIterator
      );
    }
    if (origSetAdd) {
      Object.defineProperty(Set.prototype, 'add', origSetAdd);
    }
    if (origArrayPush) {
      Object.defineProperty(Array.prototype, 'push', origArrayPush);
    }
  }
});

test('verifyReflexImageV1 rejects cyclic/generative getPrototypeOf Proxies and deep prototype chains without hanging', () => {
  const bytes = buildSampleReflexBytes();

  let cyclicCalls = 0;
  const cyclicProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        cyclicCalls += 1;
        return cyclicProxy;
      },
    }
  );
  assert.throws(
    () => verifyReflexImageV1(bytes, cyclicProxy),
    /Invalid Reflex verification limits/
  );
  assert.equal(cyclicCalls, 0);

  assert.throws(
    () => verifyReflexImageV1(bytes, Object.create(cyclicProxy)),
    /Invalid Reflex verification limits/
  );
  assert.equal(cyclicCalls, 0);

  let generativeCalls = 0;
  const generativeProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        generativeCalls += 1;
        return Object.create(generativeProxy);
      },
    }
  );
  assert.throws(
    () => verifyReflexImageV1(bytes, generativeProxy),
    /Invalid Reflex verification limits/
  );
  assert.throws(
    () => verifyReflexImageV1(bytes, Object.create(generativeProxy)),
    /Invalid Reflex verification limits/
  );
  assert.equal(generativeCalls, 0);

  let deepProto = Object.create(null);
  for (let i = 0; i < 40; i += 1) {
    deepProto = Object.create(deepProto);
  }
  assert.throws(
    () => verifyReflexImageV1(bytes, deepProto),
    /Invalid Reflex verification limits/
  );
});

test('verifyReflexImageV1 rejects non-throwing Proxies and Proxy Symbol.toStringTag traps with zero trap calls', () => {
  const bytes = buildSampleReflexBytes();

  for (const proxied of [
    new Proxy({}, {}),
    new Proxy(new Date(), {}),
    new Proxy(/abc/, {}),
    new Proxy(new Error('boom'), {}),
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, proxied),
      /Invalid Reflex verification limits/
    );
  }

  let trapCalls = 0;
  const spyProxy = new Proxy(
    {},
    {
      get(target, key, receiver) {
        trapCalls += 1;
        if (key === Symbol.toStringTag) {
          return 'Object';
        }
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        trapCalls += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      ownKeys(target) {
        trapCalls += 1;
        return Reflect.ownKeys(target);
      },
      getPrototypeOf(target) {
        trapCalls += 1;
        return Reflect.getPrototypeOf(target);
      },
    }
  );

  assert.throws(
    () => verifyReflexImageV1(bytes, spyProxy),
    /Invalid Reflex verification limits/
  );
  assert.equal(trapCalls, 0);
});

test('verifyReflexImageV1 rejects Object.create of built-in prototypes while accepting plain, null-proto, and custom class limits', () => {
  const bytes = buildSampleReflexBytes();

  for (const proto of [
    Date.prototype,
    RegExp.prototype,
    Error.prototype,
    Array.prototype,
    Function.prototype,
    Boolean.prototype,
    Number.prototype,
    String.prototype,
    Map.prototype,
    Set.prototype,
    Promise.prototype,
    ArrayBuffer.prototype,
    DataView.prototype,
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, Object.create(proto)),
      /Invalid Reflex verification limits/
    );
  }

  for (const proto of [
    Date.prototype,
    RegExp.prototype,
    Error.prototype,
    Map.prototype,
    Set.prototype,
    Promise.prototype,
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, proto),
      /Invalid Reflex verification limits/
    );
  }

  class CustomLimits {
    maxObjects = 10;
  }

  const nullProtoLimits = Object.create(null);
  nullProtoLimits.maxObjects = 10;

  for (const validLimits of [
    {},
    nullProtoLimits,
    new CustomLimits(),
    Object.create({ maxObjects: 0 }),
  ]) {
    const verified = verifyReflexImageV1(bytes, validLimits);
    assert.equal(verified.valid, true);
  }
});

test('verifyReflexImageV1 rejects hostile accessors/proxies early without invoking Error[Symbol.hasInstance], Proxy traps, or .message getters', () => {
  const bytes = buildSampleReflexBytes();
  const origHasInstance = Object.getOwnPropertyDescriptor(
    Error,
    Symbol.hasInstance
  );

  let hasInstanceCalls = 0;
  let messageGetterCalls = 0;

  const hostileError = new Error('hostile');
  Object.defineProperty(hostileError, 'message', {
    configurable: true,
    get() {
      messageGetterCalls += 1;
      throw new Error('hostile .message getter invoked');
    },
  });

  const throwingTarget = Object.create(null);
  Object.defineProperty(throwingTarget, 'maxObjects', {
    enumerable: true,
    configurable: true,
    get() {
      throw hostileError;
    },
  });

  let trapCalls = 0;
  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        trapCalls += 1;
        throw hostileError;
      },
      getOwnPropertyDescriptor() {
        trapCalls += 1;
        throw hostileError;
      },
    }
  );
  // Sanity: the proxy really raises hostileError when its traps run.
  assert.throws(
    () => Reflect.getPrototypeOf(throwingProto),
    (error) => error === hostileError
  );
  trapCalls = 0;

  try {
    Object.defineProperty(Error, Symbol.hasInstance, {
      configurable: true,
      writable: true,
      value() {
        hasInstanceCalls += 1;
        throw new Error('polluted Error[Symbol.hasInstance] invoked');
      },
    });

    assert.throws(
      () => verifyReflexImageV1(bytes, throwingTarget),
      /must be a data property/
    );
    assert.throws(
      () => verifyReflexImageV1(bytes, Object.create(throwingProto)),
      /Invalid Reflex verification limits/
    );
    const detachedAb = new ArrayBuffer(4);
    const detachedView = new Uint8Array(detachedAb);
    structuredClone(detachedAb, { transfer: [detachedAb] });
    assert.throws(
      () => verifyReflexImageV1(detachedView),
      /Reflex image input must be a Uint8Array or ArrayBuffer/
    );
    assert.equal(hasInstanceCalls, 0);
    assert.equal(trapCalls, 0);
    assert.equal(messageGetterCalls, 0);
  } finally {
    if (origHasInstance) {
      Object.defineProperty(Error, Symbol.hasInstance, origHasInstance);
    } else {
      delete Error[Symbol.hasInstance];
    }
  }
});

test('verifyReflexImageV1 works identically when process.getBuiltinModule is unavailable (Node 20.0-20.15 compatibility)', async () => {
  const bytes = buildSampleReflexBytes();
  const origDesc = Object.getOwnPropertyDescriptor(process, 'getBuiltinModule');
  let compatVerify;
  try {
    delete process.getBuiltinModule;
    compatVerify =
      await import('../dist/verify.js?without-get-builtin-module=1');
  } finally {
    if (origDesc) {
      Object.defineProperty(process, 'getBuiltinModule', origDesc);
    }
  }

  assert.equal(compatVerify.verifyReflexImageV1(bytes).valid, true);
  assert.throws(
    () => compatVerify.verifyReflexImageV1(bytes, new Proxy({}, {})),
    /Invalid Reflex verification limits/
  );
  assert.throws(
    () =>
      compatVerify.verifyReflexImageV1(bytes, Object.create(new Proxy({}, {}))),
    /Invalid Reflex verification limits/
  );
  const crossRealmPromise = vm.runInNewContext('Promise.resolve(1)');
  assert.throws(
    () => compatVerify.verifyReflexImageV1(bytes, crossRealmPromise),
    /Invalid Reflex verification limits/
  );
});
