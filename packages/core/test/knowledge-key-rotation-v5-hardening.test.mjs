import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  authorityKeyPayloadV1,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationPayloadV1,
  keyRotationRootV1,
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
} from '../dist/index.js';
import { applyKnowledgeKeyRotationV5Async } from '../dist/knowledge_key_rotation_v5.js';

async function makeFixture() {
  const oldPair = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const nextPair = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const evilPair = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const oldPub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', oldPair.publicKey)
  );
  const nextPub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', nextPair.publicKey)
  );
  const evilPub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', evilPair.publicKey)
  );
  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: oldPub,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const record = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-old',
      principal: 'root',
      previousKeyId: 'root-old',
      keyId: 'root-next',
      algorithm: 'Ed25519',
      publicKey: nextPub,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 300,
    },
    oldPair.privateKey,
    webcrypto
  );
  const verifyEd25519 = async (_alg, key, msg, sig) => {
    const imported = await webcrypto.subtle.importKey(
      'raw',
      key,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return webcrypto.subtle.verify('Ed25519', imported, sig, msg);
  };
  return { oldPub, nextPub, evilPub, keyring, record, verifyEd25519 };
}

function makeDetachedUint8Array() {
  const buf = new ArrayBuffer(32);
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  return view;
}

test('V5 key rotation snapshots records once to block getter TOCTOU expiry and key-swap attacks', async () => {
  const fx = await makeFixture();

  // Expired signed rotation tries to return expiresAt=1000 during window check and 300 during signing payload hash.
  let expiresReads = 0;
  const toctouExpired = { ...fx.record };
  Object.defineProperty(toctouExpired, 'expiresAt', {
    enumerable: true,
    get() {
      expiresReads += 1;
      return expiresReads === 1 ? 1000 : 300;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationV5Async(fx.keyring, toctouExpired, {
        now: 500,
        resolveKey: () => fx.oldPub,
        verifySignature: fx.verifyEd25519,
      }),
    /signature verification failed|validity window/i
  );
  assert.equal(expiresReads, 1);

  // applyKnowledgeKeyRotationV5Async must read record.publicKey once so a getter cannot verify nextPub then install evilPub.
  let pubReads = 0;
  const toctouKeySwap = { ...fx.record };
  Object.defineProperty(toctouKeySwap, 'publicKey', {
    enumerable: true,
    get() {
      pubReads += 1;
      return pubReads === 1 ? fx.nextPub : fx.evilPub;
    },
  });
  const applied = await applyKnowledgeKeyRotationV5Async(
    fx.keyring,
    toctouKeySwap,
    {
      now: 150,
      resolveKey: () => fx.oldPub,
      verifySignature: fx.verifyEd25519,
    }
  );
  assert.equal(pubReads, 1);
  const installed = applied.keys.find((k) => k.keyId === 'root-next');
  assert.deepEqual([...installed.publicKey], [...fx.nextPub]);
});

test('V5 key rotation rejects inherited inputs, sparse arrays, detached buffers, null keyrings/options, and null-byte key ID collisions', async () => {
  const fx = await makeFixture();

  // Prototype-inherited keyring, rotation, or options must fail closed.
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(Object.create(fx.keyring), fx.record, {
        now: 150,
        resolveKey: () => fx.oldPub,
        verifySignature: () => true,
      }),
    /Malformed V5 authority keyring/i
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(fx.keyring, Object.create(fx.record), {
        now: 150,
        resolveKey: () => fx.oldPub,
        verifySignature: () => true,
      }),
    /Malformed V5 key rotation/i
  );
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(fx.keyring, fx.record, null),
    /options must be an object/i
  );
  assert.throws(
    () =>
      applyKnowledgeKeyRotationV5(null, fx.record, {
        now: 150,
        resolveKey: () => fx.oldPub,
        verifySignature: () => true,
      }),
    /Malformed V5 authority keyring/i
  );

  // Sparse keys array must fail closed with domain error.
  const sparseKeys = new Array(1);
  assert.throws(
    () => authorityKeyringRootV1({ ...fx.keyring, keys: sparseKeys }),
    /Malformed V5 authority key/i
  );

  // Detached publicKey / signature / serialized bytes must fail closed.
  assert.throws(
    () =>
      keyRotationRootV1({ ...fx.record, signature: makeDetachedUint8Array() }),
    /Malformed V5 key rotation/i
  );
  assert.throws(
    () => deserializeAuthorityKeyringV1(makeDetachedUint8Array()),
    /Expected V5 authority keyring bytes/i
  );
  assert.throws(
    () => deserializeAuthorityKeyringV1(null),
    /Expected V5 authority keyring bytes/i
  );

  // Distinct (principal, keyId) pairs that only collide under NUL-concatenation must not be falsely treated as duplicates.
  const nulKeyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'a\0b',
        keyId: 'c',
        algorithm: 'Ed25519',
        publicKey: fx.oldPub,
        notBefore: 0,
      },
      {
        version: 1,
        principal: 'a',
        keyId: 'b\0c',
        algorithm: 'Ed25519',
        publicKey: fx.nextPub,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  assert.match(authorityKeyringRootV1(nulKeyring), /^sha256-[0-9a-f]{64}$/);
});

function attachSpyGetter(target, prop, value) {
  let reads = 0;
  Object.defineProperty(target, prop, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return value;
    },
  });
  return () => reads;
}

function makeArgs() {
  return arguments;
}

test('V5 key rotation rejects prototype-stripped Error, built-in brands, built-in prototypes, and own Symbol.toStringTag before snapshotting', async () => {
  const fx = await makeFixture();
  const baseKey = fx.keyring.keys[0];
  const validOptions = {
    now: 150,
    resolveKey: () => fx.oldPub,
    verifySignature: () => true,
  };

  const makeBuiltins = () => {
    const builtins = [
      ['Error', new Error('boom')],
      ['Map', new Map()],
      ['Set', new Set()],
      ['WeakMap', new WeakMap()],
      ['WeakSet', new WeakSet()],
      ['Promise', Promise.resolve('ok')],
      ['WeakRef', new WeakRef({})],
      ['FinalizationRegistry', new FinalizationRegistry(() => {})],
      ['Date', new Date(1000)],
      ['RegExp', /abc/],
      ['ArrayBuffer', new ArrayBuffer(8)],
      ['Boolean', Object(true)],
      ['Number', Object(1)],
      ['String', Object('x')],
      ['BigInt', Object(1n)],
      ['Symbol', Object(Symbol('s'))],
      ['Arguments', makeArgs()],
    ];
    if (typeof SharedArrayBuffer === 'function') {
      builtins.push(['SharedArrayBuffer', new SharedArrayBuffer(8)]);
    }
    return builtins;
  };

  // Both normal and prototype-stripped built-ins must fail closed with 0 getter reads.
  for (const stripProto of [false, true]) {
    for (const [label, target] of makeBuiltins()) {
      const candidate = stripProto
        ? Object.setPrototypeOf(target, null)
        : target;
      const getVersionReads = attachSpyGetter(candidate, 'version', 1);
      const getPrincipalReads = attachSpyGetter(candidate, 'principal', 'root');
      const getKeyIdReads = attachSpyGetter(candidate, 'keyId', 'root-old');

      assert.throws(
        () => authorityKeyPayloadV1(candidate),
        /Malformed V5 authority key/i,
        `${label} stripped=${stripProto} key`
      );
      assert.throws(
        () => keyRotationPayloadV1(candidate),
        /Malformed V5 key rotation/i,
        `${label} stripped=${stripProto} rotation`
      );
      assert.throws(
        () => keyRotationRootV1(candidate),
        /Malformed V5 key rotation/i,
        `${label} stripped=${stripProto} rotationRoot`
      );
      assert.throws(
        () => authorityKeyringRootV1(candidate),
        /Malformed V5 authority keyring/i,
        `${label} stripped=${stripProto} keyring`
      );
      assert.throws(
        () => verifyKnowledgeKeyRotationV5(fx.keyring, fx.record, candidate),
        /options must be an object/i,
        `${label} stripped=${stripProto} options`
      );
      assert.equal(
        getVersionReads(),
        0,
        `${label} stripped=${stripProto} version getter must not run`
      );
      assert.equal(
        getPrincipalReads(),
        0,
        `${label} stripped=${stripProto} principal getter must not run`
      );
      assert.equal(
        getKeyIdReads(),
        0,
        `${label} stripped=${stripProto} keyId getter must not run`
      );
    }
  }

  // Nested prototype-stripped Error inside keyring.keys and keyring.rotations must fail with 0 getter reads.
  const nestedErrorKey = Object.setPrototypeOf(new Error('nested key'), null);
  const nestedKeyReads = attachSpyGetter(nestedErrorKey, 'version', 1);
  assert.throws(
    () => authorityKeyringRootV1({ ...fx.keyring, keys: [nestedErrorKey] }),
    /Malformed V5 authority key/i
  );
  assert.equal(nestedKeyReads(), 0);

  const nestedErrorRotation = Object.setPrototypeOf(
    new Error('nested rotation'),
    null
  );
  const nestedRotationReads = attachSpyGetter(
    nestedErrorRotation,
    'version',
    1
  );
  assert.throws(
    () =>
      authorityKeyringRootV1({
        ...fx.keyring,
        rotations: [nestedErrorRotation],
      }),
    /Malformed V5 key rotation/i
  );
  assert.equal(nestedRotationReads(), 0);

  // Object.create(Error.prototype) and built-in prototypes themselves must be rejected.
  const errorProtoChild = Object.assign(
    Object.create(Error.prototype),
    baseKey
  );
  assert.throws(
    () => authorityKeyPayloadV1(errorProtoChild),
    /Malformed V5 authority key/i
  );
  const errorProtoChildRot = Object.assign(
    Object.create(Error.prototype),
    fx.record
  );
  assert.throws(
    () => keyRotationPayloadV1(errorProtoChildRot),
    /Malformed V5 key rotation/i
  );
  for (const proto of [
    Error.prototype,
    Map.prototype,
    Set.prototype,
    Date.prototype,
    RegExp.prototype,
    Promise.prototype,
    WeakRef.prototype,
    FinalizationRegistry.prototype,
  ]) {
    assert.throws(
      () => authorityKeyPayloadV1(proto),
      /Malformed V5 authority key/i
    );
    assert.throws(
      () => keyRotationPayloadV1(proto),
      /Malformed V5 key rotation/i
    );
  }

  // Own Symbol.toStringTag (including throwing getter) must be rejected without invoking the tag getter.
  let tagGetterCalls = 0;
  for (const base of [
    Object.assign({}, baseKey),
    Object.assign(Object.create(null), baseKey),
  ]) {
    Object.defineProperty(base, Symbol.toStringTag, {
      configurable: true,
      get() {
        tagGetterCalls += 1;
        throw new Error('toStringTag getter must not run');
      },
    });
    assert.throws(
      () => authorityKeyPayloadV1(base),
      /Malformed V5 authority key/i
    );
  }
  const taggedRotation = Object.assign(Object.create(null), fx.record);
  Object.defineProperty(taggedRotation, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Object';
    },
  });
  assert.throws(
    () => keyRotationPayloadV1(taggedRotation),
    /Malformed V5 key rotation/i
  );
  assert.equal(tagGetterCalls, 0);

  // Legitimate null-prototype plain records remain accepted.
  const nullKey = Object.assign(Object.create(null), baseKey);
  const nullRotation = Object.assign(Object.create(null), fx.record);
  const nullKeyring = Object.assign(Object.create(null), {
    version: 1,
    sequence: 0,
    keys: [nullKey],
    rotations: [],
  });
  const nullOptions = Object.assign(Object.create(null), validOptions);
  assert.deepEqual(
    [...authorityKeyPayloadV1(nullKey)],
    [...authorityKeyPayloadV1(baseKey)]
  );
  assert.equal(keyRotationRootV1(nullRotation), keyRotationRootV1(fx.record));
  assert.equal(
    authorityKeyringRootV1(nullKeyring),
    authorityKeyringRootV1(fx.keyring)
  );
  verifyKnowledgeKeyRotationV5(nullKeyring, nullRotation, nullOptions);
});

test('V5 key rotation rejects stripped Error and Promise on Node 20/22 without structuredClone', async () => {
  const fx = await makeFixture();
  const originalIsErrorDescriptor = Object.getOwnPropertyDescriptor(
    Error,
    'isError'
  );
  const originalStructuredCloneDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  let cloneCalls = 0;
  try {
    if (originalIsErrorDescriptor?.configurable) {
      delete Error.isError;
    } else if (originalIsErrorDescriptor) {
      Object.defineProperty(Error, 'isError', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      writable: true,
      value() {
        cloneCalls += 1;
        throw new Error('structuredClone must not be called');
      },
    });
    const mod = await import('../dist/knowledge_key_rotation_v5.js?node20-sim');

    // Stripped Error without Symbol.toStringTag (caught by Object.prototype.toString).
    const strippedErr = Object.assign(
      Object.setPrototypeOf(new Error('node20'), null),
      fx.record
    );
    const errReads = attachSpyGetter(strippedErr, 'keyId', 'root-next');
    assert.throws(
      () => mod.keyRotationRootV1(strippedErr),
      /Malformed V5 key rotation/i
    );
    assert.equal(errReads(), 0);

    // Stripped Error with spoofed Symbol.toStringTag getter (caught by own-property check without invoking getter).
    const spoofedErr = Object.assign(
      Object.setPrototypeOf(new Error('spoofed'), null),
      fx.record
    );
    let tagReads = 0;
    Object.defineProperty(spoofedErr, Symbol.toStringTag, {
      configurable: true,
      get() {
        tagReads += 1;
        return 'Object';
      },
    });
    const spoofedKeyIdReads = attachSpyGetter(spoofedErr, 'keyId', 'root-next');
    assert.throws(
      () => mod.keyRotationRootV1(spoofedErr),
      /Malformed V5 key rotation/i
    );
    assert.equal(tagReads, 0);
    assert.equal(spoofedKeyIdReads(), 0);

    // Stripped Promise (Object.prototype.toString returns '[object Object]', caught by PROMISE_THEN brand probe).
    const strippedPromise = Object.assign(
      Object.setPrototypeOf(Promise.resolve('ok'), null),
      fx.keyring.keys[0]
    );
    const promiseReads = attachSpyGetter(strippedPromise, 'version', 1);
    assert.throws(
      () => mod.authorityKeyPayloadV1(strippedPromise),
      /Malformed V5 authority key/i
    );
    assert.equal(promiseReads(), 0);

    // Stripped WeakRef and FinalizationRegistry report '[object Object]' on Node 20/22 and must be rejected with 0 getter reads.
    for (const [label, target] of [
      ['WeakRef', new WeakRef({})],
      ['FinalizationRegistry', new FinalizationRegistry(() => {})],
    ]) {
      const strippedWeak = Object.assign(
        Object.setPrototypeOf(target, null),
        fx.keyring.keys[0]
      );
      const weakReads = attachSpyGetter(strippedWeak, 'version', 1);
      assert.throws(
        () => mod.authorityKeyPayloadV1(strippedWeak),
        /Malformed V5 authority key/i,
        `${label} stripped`
      );
      assert.equal(weakReads(), 0, `${label} stripped getter must not run`);
    }

    // Revoked Proxy fails closed with domain error rather than raw TypeError.
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    assert.throws(
      () => mod.authorityKeyPayloadV1(revoked),
      (err) =>
        !(err instanceof TypeError) &&
        /Malformed V5 authority key/i.test(err.message)
    );
    assert.throws(
      () => mod.authorityKeyringRootV1({ ...fx.keyring, keys: revoked }),
      (err) =>
        !(err instanceof TypeError) &&
        /Malformed V5 authority keyring/i.test(err.message)
    );

    // Legitimate null-prototype plain record remains accepted and reads getter once.
    const nullRecord = Object.assign(Object.create(null), fx.record);
    const keyIdReads = attachSpyGetter(nullRecord, 'keyId', fx.record.keyId);
    assert.equal(
      mod.keyRotationRootV1(nullRecord),
      keyRotationRootV1(fx.record)
    );
    assert.equal(keyIdReads(), 1);
    assert.equal(cloneCalls, 0);
  } finally {
    if (originalIsErrorDescriptor) {
      Object.defineProperty(Error, 'isError', originalIsErrorDescriptor);
    }
    if (originalStructuredCloneDescriptor) {
      Object.defineProperty(
        globalThis,
        'structuredClone',
        originalStructuredCloneDescriptor
      );
    } else {
      delete globalThis.structuredClone;
    }
  }
});
