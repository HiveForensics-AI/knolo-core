import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import * as core from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
} from '../dist/kite/index.js';

const QUESTION = 'Can contractor A access production?';

function makeImageBytes() {
  return core.createKnowledgeImageV5({
    actor: 'kite-session-hardening',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('The security policy forbids contractor access.\n'),
        meta: { source: 'policy.md' },
      },
    ],
  }).bytes;
}

function makeInput(overrides = {}) {
  return {
    image: makeImageBytes(),
    contract: {
      format: 'knolo-kite-contract-1',
      question: QUESTION,
      obligations: [
        { id: 'policy', kind: 'authority', term: 'security policy' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'contractor access',
      support: [],
      oppose: ['policy'],
      require: [],
      conflicts: [],
      completeness: [],
    },
    ...overrides,
  };
}

function makeRevokedProxy(target = {}) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

test('createKiteSession rejects non-plain input, built-ins, prototypes, arrays, and throwing/revoked proxies', () => {
  const nullProtoExotics = [
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new SharedArrayBuffer(8), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new String('x'), null),
    Object.setPrototypeOf(new Number(1), null),
    Object.setPrototypeOf(new Boolean(true), null),
    Object.setPrototypeOf(Object(Symbol('s')), null),
    Object.setPrototypeOf(Object(1n), null),
    Object.setPrototypeOf(new Error('boom'), null),
  ];
  for (const bad of [
    null,
    undefined,
    'bad',
    42,
    [],
    new Date(),
    new Map(),
    new Set(),
    /x/,
    Date.prototype,
    Map.prototype,
    Set.prototype,
    ...nullProtoExotics,
  ]) {
    assert.throws(
      () => createKiteSession(bad),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
  const throwingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('trap boom');
      },
    }
  );
  assert.throws(
    () => createKiteSession(throwingProxy),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => createKiteSession(makeRevokedProxy()),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => createKiteSession(makeInput({ image: makeRevokedProxy() })),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );
});

test('createKiteSession ignores inherited Object.prototype fields on plain input and rejects non-plain prototypes', () => {
  const base = makeInput();
  const inherited = Object.create(base);
  assert.throws(
    () => createKiteSession(inherited),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Pollute Object.prototype with invalid optional fields: plain input must ignore them via ownField.
  Object.defineProperty(Object.prototype, 'bounds', {
    configurable: true,
    value: { maxGraphNodes: Infinity },
  });
  Object.defineProperty(Object.prototype, 'changes', {
    configurable: true,
    value: 'invalid-inherited-changes',
  });
  Object.defineProperty(Object.prototype, 'completeness', {
    configurable: true,
    value: 'invalid-inherited-completeness',
  });
  Object.defineProperty(Object.prototype, 'graph', {
    configurable: true,
    value: 12345,
  });
  try {
    const session = createKiteSession(base);
    assert.equal(session.contract.question, QUESTION);
    assert.equal(session.semanticRoot, null);
  } finally {
    delete Object.prototype.bounds;
    delete Object.prototype.changes;
    delete Object.prototype.completeness;
    delete Object.prototype.graph;
  }
});

test('createKiteSession copyImage rejects numbers (OOM vector), strings, arrays, non-Uint8Array views, SharedArrayBuffer, detached ArrayBuffer, and out-of-bounds RAB views', () => {
  const base = makeInput();
  for (const badImage of [
    null,
    undefined,
    1_000_000_000,
    5,
    'abc',
    [1, 2, 3],
    new Int32Array(4),
    new DataView(new ArrayBuffer(8)),
    new SharedArrayBuffer(16),
    new Uint8Array(new SharedArrayBuffer(16)),
  ]) {
    assert.throws(
      () => createKiteSession({ ...base, image: badImage }),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID',
      `expected KITE_IMAGE_INVALID for ${typeof badImage}`
    );
  }

  // Detached ArrayBuffer and Uint8Array backed by a detached ArrayBuffer.
  const ab = base.image.buffer.slice(
    base.image.byteOffset,
    base.image.byteOffset + base.image.byteLength
  );
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => createKiteSession({ ...base, image: ab }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  const ab2 = base.image.buffer.slice(
    base.image.byteOffset,
    base.image.byteOffset + base.image.byteLength
  );
  const viewOnDetached = new Uint8Array(ab2);
  structuredClone(ab2, { transfer: [ab2] });
  assert.throws(
    () => createKiteSession({ ...base, image: viewOnDetached }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  // Out-of-bounds Uint8Array view on a shrunk ResizableArrayBuffer (ES2024 RAB).
  const rab = new ArrayBuffer(32, { maxByteLength: 64 });
  const oobView = new Uint8Array(rab, 16, 8);
  rab.resize(8);
  assert.throws(
    () => createKiteSession({ ...base, image: oobView }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );
});

test('createKiteSession accepts cross-realm Uint8Array, ArrayBuffer, Buffer slice with a non-zero byteOffset with byteOffset > 0, and Uint8Array subclass without calling Symbol.iterator', async () => {
  const bytes = makeImageBytes();
  // Cross-realm Uint8Array and ArrayBuffer
  const crossUint8 = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(bytes),
  });
  const crossAb = vm.runInNewContext('new Uint8Array(src).buffer', {
    src: Array.from(bytes),
  });
  const crossInput = vm.runInNewContext('({ contract, rules, image })', {
    contract: makeInput().contract,
    rules: makeInput().rules,
    image: crossUint8,
  });

  const s1 = createKiteSession(crossInput);
  const r1 = await evaluateKiteSession(s1);
  assert.equal(r1.question, QUESTION);

  const s2 = createKiteSession(makeInput({ image: crossAb }));
  const r2 = await evaluateKiteSession(s2);
  assert.deepEqual(r2, r1);

  // Node.js Buffer slice with non-zero byteOffset into a larger backing buffer.
  const backing = Buffer.alloc(bytes.length + 32);
  backing.set(bytes, 16);
  const slicedBuf = backing.subarray(16, 16 + bytes.length);
  assert.equal(slicedBuf.byteOffset, 16);
  const sBuf = createKiteSession(makeInput({ image: slicedBuf }));
  const rBuf = await evaluateKiteSession(sBuf);
  assert.deepEqual(rBuf, r1);

  // Uint8Array subclass with throwing Symbol.iterator must still copy raw bytes.
  let iteratorCalled = 0;
  class PoisonedUint8 extends Uint8Array {
    [Symbol.iterator]() {
      iteratorCalled += 1;
      throw new Error('iterator must not be called');
    }
  }
  const sub = new PoisonedUint8(bytes.length);
  sub.set(bytes);
  const s3 = createKiteSession(makeInput({ image: sub }));
  assert.equal(iteratorCalled, 0);
  const r3 = await evaluateKiteSession(s3);
  assert.deepEqual(r3, r1);
});

test('evaluateKiteSession rejects non-plain session/options, revoked Proxies, and ignores Object.prototype question/asOf', async () => {
  const session = createKiteSession(makeInput());
  for (const badSession of [
    null,
    undefined,
    [],
    new Date(),
    'bad',
    makeRevokedProxy(),
  ]) {
    await assert.rejects(
      () => evaluateKiteSession(badSession),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
  for (const badOptions of [
    null,
    [],
    new Date(),
    'bad',
    123,
    makeRevokedProxy(),
  ]) {
    await assert.rejects(
      () => evaluateKiteSession(session, badOptions),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }

  // Revoked Proxy on every nested session field must throw KiteError, never raw V8 TypeError.
  await assert.rejects(
    () => evaluateKiteSession({ ...session, contract: makeRevokedProxy() }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: { ...session.contract, obligations: makeRevokedProxy([]) },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  await assert.rejects(
    () => evaluateKiteSession({ ...session, rules: makeRevokedProxy() }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  await assert.rejects(
    () => evaluateKiteSession({ ...session, completeness: makeRevokedProxy() }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  await assert.rejects(
    () => evaluateKiteSession({ ...session, changes: makeRevokedProxy() }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        changes: { ...session.changes, changes: makeRevokedProxy([]) },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  // Null-prototype Date exotic built-in must be rejected even with null proto.
  const nullProtoDate = Object.setPrototypeOf(new Date(), null);
  await assert.rejects(
    () => evaluateKiteSession(session, nullProtoDate),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Object.prototype-polluted question and asOf must be ignored on plain options.
  Object.defineProperty(Object.prototype, 'question', {
    configurable: true,
    value: 'Wrong inherited question?',
  });
  Object.defineProperty(Object.prototype, 'asOf', {
    configurable: true,
    value: 'not-a-date',
  });
  try {
    const res = await evaluateKiteSession(session, {});
    assert.equal(res.question, QUESTION);
    assert.equal(res.asOf, null);
    assert.equal(res.met.length, 1);
  } finally {
    delete Object.prototype.question;
    delete Object.prototype.asOf;
  }

  // Object.prototype['0'] throwing setter and Object.prototype.get must not break
  // session.ts snapshotDenseArray / defineIndex. Pollution stays active through
  // the options, contract, and obligation snapshot reads/writes that precede
  // semanticRoot, and is removed by the semanticRoot getter before downstream
  // parsers and mountKiteImage run. The post-mount met / unmet / retrievals /
  // witness writes reuse the same null-prototype defineIndex, and the downstream
  // discover.ts / errors.ts modules are outside this change.
  Object.defineProperty(Object.prototype, '0', {
    configurable: true,
    set() {
      throw new Error('Object.prototype[0] setter must not be invoked');
    },
  });
  Object.defineProperty(Object.prototype, 'get', {
    configurable: true,
    value() {
      throw new Error('Object.prototype.get must not affect defineIndex');
    },
  });
  let pollutionActiveAtLastRead = false;
  try {
    const guardedSession = {
      ...session,
      get semanticRoot() {
        pollutionActiveAtLastRead =
          Object.getOwnPropertyDescriptor(Object.prototype, '0') !==
            undefined &&
          Object.getOwnPropertyDescriptor(Object.prototype, 'get') !==
            undefined;
        delete Object.prototype['0'];
        delete Object.prototype.get;
        return session.semanticRoot;
      },
    };
    const resPolluted = await evaluateKiteSession(guardedSession, {});
    assert.equal(resPolluted.question, QUESTION);
    assert.equal(resPolluted.met.length, 1);
    assert.equal(pollutionActiveAtLastRead, true);
  } finally {
    delete Object.prototype['0'];
    delete Object.prototype.get;
  }

  // Null-prototype plain options object is accepted (positive control).
  const nullProtoOpts = Object.assign(Object.create(null), {
    question: QUESTION,
  });
  const res2 = await evaluateKiteSession(session, nullProtoOpts);
  assert.equal(res2.question, QUESTION);
});

test('evaluateKiteSession reads contract.question, contract.obligations, obligation fields, and bounds once (anti-TOCTOU)', async () => {
  const session = createKiteSession(makeInput());
  let questionReads = 0;
  let obligationsReads = 0;
  let boundsReads = 0;
  let idReads = 0;
  let kindReads = 0;

  const originalObligation = session.contract.obligations[0];
  const singleReadObligation = {
    get id() {
      idReads += 1;
      return idReads === 1 ? originalObligation.id : 'mutated-id';
    },
    get kind() {
      kindReads += 1;
      return kindReads === 1 ? originalObligation.kind : 'evidence';
    },
    term: originalObligation.term,
  };
  const originalBounds = session.bounds;
  const tamperedSession = {
    ...session,
    contract: {
      format: session.contract.format,
      get question() {
        questionReads += 1;
        return questionReads === 1 ? QUESTION : 'Mutated second read?';
      },
      get obligations() {
        obligationsReads += 1;
        return obligationsReads === 1
          ? [singleReadObligation, ...session.contract.obligations.slice(1)]
          : Array.from({ length: 100 }, () => originalObligation);
      },
    },
    get bounds() {
      boundsReads += 1;
      return boundsReads === 1
        ? { ...originalBounds }
        : { ...originalBounds, maxRetrievals: 99999, leaked: true };
    },
  };

  const result = await evaluateKiteSession(tamperedSession);
  assert.equal(questionReads, 1);
  assert.equal(obligationsReads, 1);
  assert.equal(boundsReads, 1);
  assert.equal(idReads, 1);
  assert.equal(kindReads, 1);
  assert.equal(result.question, QUESTION);
  assert.equal(result.met[0].id, originalObligation.id);
  assert.equal(result.met[0].kind, originalObligation.kind);
  assert.equal('leaked' in result.bounds, false);
});

test('evaluateKiteSession rejects sparse, null/non-object obligations, unbounded changes Proxy, and tampered bounds/image', async () => {
  const session = createKiteSession(makeInput());

  // Sparse obligations array
  const sparse = [];
  sparse.length = 1;
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: { ...session.contract, obligations: sparse },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Null / non-object obligation element must throw KiteError, not raw TypeError
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: { ...session.contract, obligations: [null] },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Synthetic sparse Proxy with huge length on session.changes.changes fails closed at index 0 in parseKiteChanges
  const hugeChangesProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        changes: { ...session.changes, changes: hugeChangesProxy },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Tampered bounds (maxGraphNodes = Infinity) must be rejected by resolveKiteBounds
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        bounds: { ...session.bounds, maxGraphNodes: Infinity },
      }),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );

  // Tampered image (non-binary) must fail closed with KITE_IMAGE_INVALID
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        image: 1_000_000_000,
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );
});

test('evaluateKiteSession rejects length-mutating obligations and enforces bounds.maxRetrievals fail-closed', async () => {
  const session = createKiteSession(makeInput());
  const baseObligation = session.contract.obligations[0];

  // Length mutation mid-snapshot must throw KITE_CONTRACT_INVALID.
  const mutating = [baseObligation, baseObligation];
  Object.defineProperty(mutating, 0, {
    configurable: true,
    enumerable: true,
    get() {
      mutating.length = 1;
      return baseObligation;
    },
  });
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: { ...session.contract, obligations: mutating },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Exceeding bounds.maxRetrievals must throw BOUND_EXCEEDED before discovering.
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        bounds: { ...session.bounds, maxRetrievals: 1 },
        contract: {
          ...session.contract,
          obligations: [baseObligation, { ...baseObligation, id: 'policy2' }],
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'BOUND_EXCEEDED' &&
      err.path === 'bounds.maxRetrievals'
  );

  // Throwing Proxy traps on session fields must map cleanly to KiteError (no raw V8/Proxy leak).
  const throwingSession = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('raw proxy trap');
      },
    }
  );
  await assert.rejects(
    () => evaluateKiteSession(throwingSession),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('isPlainRecord rejects prototype-stripped DataView over detached or out-of-bounds resizable buffers', async () => {
  const session = createKiteSession(makeInput());
  const detached = new ArrayBuffer(8);
  const detachedView = new DataView(detached);
  Object.setPrototypeOf(detachedView, null);
  structuredClone(detached, { transfer: [detached] });
  assert.equal(detached.byteLength, 0);
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new DataView(rab, 8, 8);
  Object.setPrototypeOf(oobView, null);
  rab.resize(4);
  for (const view of [detachedView, oobView]) {
    await assert.rejects(() => evaluateKiteSession(session, view), KiteError);
    await assert.rejects(() => evaluateKiteSession(view, {}), KiteError);
    assert.throws(() => createKiteSession(view), KiteError);
  }
});

test('isPlainRecord never runs Promise constructor / Symbol.species user code and rejects constructor-tampered Promises', async () => {
  const session = createKiteSession(makeInput());
  let calls = 0;
  const getterCtor = Object.setPrototypeOf(Promise.resolve(), null);
  Object.defineProperty(getterCtor, 'constructor', {
    configurable: true,
    get() {
      calls += 1;
      return Promise;
    },
  });
  const numericCtor = Object.setPrototypeOf(Promise.resolve(), null);
  numericCtor.constructor = 1;
  const speciesCtor = Object.setPrototypeOf(Promise.resolve(), null);
  speciesCtor.constructor = {
    get [Symbol.species]() {
      calls += 1;
      return Promise;
    },
  };
  const throwingCtor = Object.setPrototypeOf(Promise.resolve(), null);
  Object.defineProperty(throwingCtor, 'constructor', {
    get() {
      calls += 1;
      throw new Error('constructor getter must not run');
    },
  });
  for (const p of [getterCtor, numericCtor, speciesCtor, throwingCtor]) {
    await assert.rejects(() => evaluateKiteSession(session, p), KiteError);
    assert.throws(() => createKiteSession(p), KiteError);
  }
  // A plain prototype-stripped Promise is still identified by the brand probe.
  const bare = Object.setPrototypeOf(Promise.resolve(), null);
  await assert.rejects(() => evaluateKiteSession(session, bare), KiteError);

  // Polluted Object[Symbol.species] / Object.prototype.constructor: the probe is
  // skipped instead of running user code.
  Object.defineProperty(Object, Symbol.species, {
    configurable: true,
    get() {
      calls += 1;
      return Promise;
    },
  });
  try {
    const reparented = Object.setPrototypeOf(
      Promise.resolve(),
      Object.prototype
    );
    await evaluateKiteSession(session, reparented).catch(() => {});
    await evaluateKiteSession(session, {});
  } finally {
    delete Object[Symbol.species];
  }
  assert.equal(calls, 0);
  // Own constructor on an otherwise plain record is rejected (never a field).
  await assert.rejects(
    () => evaluateKiteSession(session, { constructor: 'x' }),
    KiteError
  );
});

test('isPlainRecord rejects cross-realm Date/Error/RegExp prototypes without a toStringTag', async () => {
  const session = createKiteSession(makeInput());
  for (const expr of [
    'Date.prototype',
    'Error.prototype',
    'RegExp.prototype',
  ]) {
    const foreign = vm.runInNewContext(expr);
    await assert.rejects(
      () => evaluateKiteSession(session, foreign),
      KiteError
    );
    assert.throws(() => createKiteSession(foreign), KiteError);
  }
  // Cross-realm plain records stay accepted.
  const res = await evaluateKiteSession(session, vm.runInNewContext('({})'));
  assert.equal(res.question, QUESTION);
});

test('forged KiteError thrown by getters or Proxy traps is normalized, not rethrown', async () => {
  const session = createKiteSession(makeInput());
  const forged = () => new KiteError('BOUND_EXCEEDED', 'forged', 'forged.path');
  const options = {
    get question() {
      throw forged();
    },
  };
  await assert.rejects(
    () => evaluateKiteSession(session, options),
    (error) =>
      error instanceof KiteError &&
      error.message !== 'forged' &&
      error.path !== 'forged.path'
  );
  const obligations = new Proxy([session.contract.obligations[0]], {
    get(target, key, receiver) {
      if (key === '0') throw forged();
      return Reflect.get(target, key, receiver);
    },
  });
  await assert.rejects(
    () =>
      evaluateKiteSession(
        { ...session, contract: { ...session.contract, obligations } },
        {}
      ),
    (error) =>
      error instanceof KiteError &&
      error.message !== 'forged' &&
      error.path === 'session.contract.obligations.0'
  );
  const lengthForged = new Proxy([session.contract.obligations[0]], {
    get(target, key, receiver) {
      if (key === 'length') throw forged();
      return Reflect.get(target, key, receiver);
    },
  });
  await assert.rejects(
    () =>
      evaluateKiteSession(
        {
          ...session,
          contract: { ...session.contract, obligations: lengthForged },
        },
        {}
      ),
    (error) => error instanceof KiteError && error.message !== 'forged'
  );
});

test('evaluateKiteSession preserves BOUND_EXCEEDED verdict (certificate: null) for valid sessions with >10,000 changes (v4 K1)', async () => {
  const baseSession = createKiteSession(makeInput());
  const obId = baseSession.contract.obligations[0].id;
  const manyChanges = Array.from({ length: 10_001 }, (_, i) => ({
    id: `chg-${String(i).padStart(5, '0')}`,
    kind: 'amend',
    obligationId: obId,
  }));
  const session = createKiteSession(
    makeInput({
      changes: {
        format: 'knolo-kite-changes-1',
        changes: manyChanges,
      },
    })
  );
  const result = await evaluateKiteSession(session);
  assert.equal(result.verdict, 'BOUND_EXCEEDED');
  assert.equal(result.certificate, null);
  assert.equal(result.worldsChecked, 0);
});

test('evaluateKiteSession deep-revalidates contract, rules, completeness, and changes without raw TypeErrors or post-await TOCTOU (v4 M1)', async () => {
  const session = createKiteSession(makeInput());

  // Malformed changes element [null] throws KiteError, never raw V8 TypeError
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        changes: { format: 'knolo-kite-changes-1', changes: [null] },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Empty/malformed rules object throws KiteError, never raw V8 TypeError
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        rules: {},
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Malformed completeness declarations throws KiteError
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        completeness: {
          format: 'knolo-kite-completeness-1',
          declarations: [null],
        },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Invalid obligation kind domain is rejected by parseKiteContract
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: {
          ...session.contract,
          obligations: [
            { ...session.contract.obligations[0], kind: 'not-a-valid-kind' },
          ],
        },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Getter inside session.rules is read only during upfront parseKiteRules snapshot, never re-read after await
  let supportReads = 0;
  const trackedRules = {
    format: session.rules.format,
    proposition: session.rules.proposition,
    get support() {
      supportReads += 1;
      return supportReads === 1 ? [...session.rules.support] : ['evil-flip'];
    },
    oppose: [...session.rules.oppose],
    require: [...session.rules.require],
    conflicts: [...session.rules.conflicts],
    completeness: [...session.rules.completeness],
  };
  const baseline = await evaluateKiteSession(session);
  const res = await evaluateKiteSession({
    ...session,
    rules: trackedRules,
  });
  assert.equal(supportReads, 1);
  assert.equal(res.verdict, baseline.verdict);
});

test('evaluateKiteSession normalizes obligation Proxy traps, mid-read revocation, and Object.prototype setters', async () => {
  const session = createKiteSession(makeInput());
  const baseOb = session.contract.obligations[0];

  // 1. Proxy whose getOwnPropertyDescriptor trap throws on 'id' (passes isPlainRecord which only checks 'constructor')
  const throwingDescProxy = new Proxy(
    { ...baseOb },
    {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'id') {
          throw new Error('trap boom on id');
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: {
          ...session.contract,
          obligations: [throwingDescProxy],
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'session.contract.obligations.0.id'
  );

  // 2. Revocable Proxy revoked inside its id getter before kind is checked
  const revocable = Proxy.revocable(
    {
      get id() {
        revocable.revoke();
        return baseOb.id;
      },
      kind: baseOb.kind,
      term: baseOb.term,
    },
    {}
  );
  await assert.rejects(
    () =>
      evaluateKiteSession({
        ...session,
        contract: {
          ...session.contract,
          obligations: [revocable.proxy],
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'session.contract.obligations.0.kind'
  );

  // 3. Polluted throwing setters on Object.prototype.id / kind / term must not break obligation snapshotting
  for (const prop of ['id', 'kind', 'term']) {
    Object.defineProperty(Object.prototype, prop, {
      configurable: true,
      set() {
        throw new Error(`Object.prototype.${prop} setter must not run`);
      },
    });
  }
  try {
    const res = await evaluateKiteSession(session);
    assert.equal(typeof res.verdict, 'string');
  } finally {
    delete Object.prototype.id;
    delete Object.prototype.kind;
    delete Object.prototype.term;
  }
});
