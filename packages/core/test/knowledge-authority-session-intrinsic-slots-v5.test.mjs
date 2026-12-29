import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  authorityEnvelopePayloadV1,
  authoritySessionRootV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const KEYRING_ROOT = `sha256-${'a'.repeat(64)}`;
const DIGEST_B = `sha256-${'b'.repeat(64)}`;
const DIGEST_C = `sha256-${'c'.repeat(64)}`;
const DIGEST_D = `sha256-${'d'.repeat(64)}`;
const DIGEST_E = `sha256-${'e'.repeat(64)}`;

async function makeSignedFixture() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} },
    ],
  });
  const expression = 'FROM chunk SEARCH "alpha" LIMIT 10';
  const query = queryKnowledgeImageV5(image, expression);
  const authorizationRoot = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  ).authorizationRoot;
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot,
    keyringRoot: KEYRING_ROOT,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [],
    signature: new Uint8Array(),
  };
  envelope.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(envelope)
    )
  );
  const keyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }],
  };
  return { policy, image, expression, envelope, keyring };
}

test('verifyKnowledgeAuthoritySessionWithEd25519 rejects forged binary prototypes instead of trusting instanceof', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();
  const forged = [
    Object.create(Uint8Array.prototype),
    Object.create(ArrayBuffer.prototype),
    Object.assign(Object.create(ArrayBuffer.prototype), { length: 16 }),
  ];
  if (typeof SharedArrayBuffer !== 'undefined') {
    forged.push(Object.create(SharedArrayBuffer.prototype));
    forged.push(
      Object.assign(Object.create(SharedArrayBuffer.prototype), { length: 16 })
    );
  }
  for (const badImage of forged) {
    let called = false;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthoritySessionWithEd25519(
          { image: badImage, expression, policy, envelope, now: 150 },
          () => {
            called = true;
            return keyring;
          },
          webcrypto
        ),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Malformed V5 authority session image/i.test(err.message)
    );
    assert.equal(called, false);
  }
});

test('verifyKnowledgeAuthoritySessionWithEd25519 copies intrinsic Uint8Array bytes without spoofed buffer, byteOffset, or iterator overrides', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();
  const padded = new Uint8Array(image.bytes.length + 12);
  padded.set(image.bytes, 4);
  const decoy = new Uint8Array(image.bytes.length);
  let bufferReads = 0;
  let offsetReads = 0;
  let lengthReads = 0;
  let iteratorReads = 0;
  class SpoofedUint8Array extends Uint8Array {
    get buffer() {
      bufferReads += 1;
      return decoy.buffer;
    }
    get byteOffset() {
      offsetReads += 1;
      return 0;
    }
    get byteLength() {
      lengthReads += 1;
      return decoy.length;
    }
    [Symbol.iterator]() {
      iteratorReads += 1;
      return decoy[Symbol.iterator]();
    }
  }
  const spoofed = new SpoofedUint8Array(padded.buffer, 4, image.bytes.length);
  const res = await verifyKnowledgeAuthoritySessionWithEd25519(
    { image: spoofed, expression, policy, envelope, now: 150 },
    () => keyring,
    webcrypto
  );
  assert.equal(res.stateRoot, image.stateRoot);
  assert.equal(bufferReads, 0);
  assert.equal(offsetReads, 0);
  assert.equal(lengthReads, 0);
  assert.equal(iteratorReads, 0);
});

test('authoritySessionRootV1 and verifyKnowledgeAuthoritySessionWithEd25519 reject prototype-stripped and cross-realm exotic built-ins', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();
  const baseRoots = {
    stateRoot: KEYRING_ROOT,
    planRoot: DIGEST_B,
    resultRoot: DIGEST_C,
    authorizationRoot: DIGEST_D,
    envelopeRoot: DIGEST_E,
  };
  const factories = [
    () => Object.setPrototypeOf(new Map(), Object.prototype),
    () => Object.setPrototypeOf(new Set(), null),
    () => Object.setPrototypeOf(new Date(0), Object.prototype),
    () => Object.setPrototypeOf(/abc/, null),
    () => Object.setPrototypeOf(new Error('e'), Object.prototype),
    // An Error stripped of its prototype can spoof the toString brand on
    // runtimes without Error.isError by owning Symbol.toStringTag = 'Object'.
    () => {
      const stripped = Object.setPrototypeOf(new Error('e'), null);
      Object.defineProperty(stripped, Symbol.toStringTag, {
        value: 'Object',
        configurable: true,
      });
      return stripped;
    },
    () => {
      const stripped = Object.setPrototypeOf(new Error('e'), Object.prototype);
      Object.defineProperty(stripped, Symbol.toStringTag, {
        value: 'Object',
        configurable: true,
      });
      return stripped;
    },
    () => Object.setPrototypeOf(new WeakMap(), Object.prototype),
    () => Object.setPrototypeOf(new WeakSet(), Object.prototype),
    () => Object.setPrototypeOf(new Boolean(true), Object.prototype),
    () => Object.setPrototypeOf(new Number(1), Object.prototype),
    () => Object.setPrototypeOf(new String('a'), Object.prototype),
    () => vm.runInNewContext('new Map()'),
    () => vm.runInNewContext('new Date(0)'),
  ];

  for (const make of factories) {
    const rootInput = Object.assign(make(), baseRoots);
    assert.throws(
      () => authoritySessionRootV1(rootInput),
      /Malformed V5 authority session root input/i
    );

    const sessionInput = Object.assign(make(), {
      image,
      expression,
      policy,
      envelope,
      now: 150,
    });
    let called = false;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthoritySessionWithEd25519(
          sessionInput,
          () => {
            called = true;
            return keyring;
          },
          webcrypto
        ),
      /Malformed V5 authority session input/i
    );
    assert.equal(called, false);
  }
});

test('authoritySessionRootV1 and verifyKnowledgeAuthoritySessionWithEd25519 single-read inherited/own optional fields and reject -0 now', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();

  // now: -0 rejected, now: 0 accepted by the integer gate (envelope window rejects later).
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        { image, expression, policy, envelope, now: -0 },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session now/i
  );

  let actionReads = 0;
  const inputWithActionGetter = {
    image,
    expression,
    policy,
    envelope,
    now: 150,
  };
  Object.defineProperty(inputWithActionGetter, 'action', {
    enumerable: true,
    get() {
      actionReads += 1;
      return 'query';
    },
  });
  const res = await verifyKnowledgeAuthoritySessionWithEd25519(
    inputWithActionGetter,
    () => keyring,
    webcrypto
  );
  assert.equal(res.stateRoot, image.stateRoot);
  assert.equal(actionReads, 1);

  let krReads = 0;
  const rootInput = {
    stateRoot: KEYRING_ROOT,
    planRoot: DIGEST_B,
    resultRoot: DIGEST_C,
    authorizationRoot: DIGEST_D,
    envelopeRoot: DIGEST_E,
  };
  Object.defineProperty(rootInput, 'keyringRoot', {
    enumerable: true,
    get() {
      krReads += 1;
      return KEYRING_ROOT;
    },
  });
  const digest = authoritySessionRootV1(rootInput);
  assert.match(digest, /^sha256-[0-9a-f]{64}$/);
  assert.equal(krReads, 1);

  // Detached ArrayBuffer rejected.
  const buf = image.bytes.buffer.slice(0);
  structuredClone(buf, { transfer: [buf] });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        { image: buf, expression, policy, envelope, now: 150 },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session image/i
  );
});

test('verifyKnowledgeAuthoritySessionWithEd25519 rejects array length mutation in policy.rules, envelope.delegations, and expression.filters', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();

  const mutatingRules = [];
  Object.defineProperty(mutatingRules, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingRules.length = 2;
      return { effect: 'allow', action: 'query', principal: 'alice' };
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression,
          policy: { ...policy, rules: mutatingRules },
          envelope,
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session policy/i
  );

  const mutatingDelegations = [];
  Object.defineProperty(mutatingDelegations, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingDelegations.length = 2;
      return {
        version: 1,
        delegator: 'root',
        delegatee: 'alice',
        action: 'query',
        issuedAt: 100,
        expiresAt: 300,
        algorithm: 'Ed25519',
        signature: new Uint8Array([1]),
      };
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression,
          policy,
          envelope: { ...envelope, delegations: mutatingDelegations },
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session envelope/i
  );

  const mutatingFilters = [];
  Object.defineProperty(mutatingFilters, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingFilters.length = 2;
      return { field: 'kind', op: '=', value: 'chunk' };
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression: {
            version: 1,
            source: 'knowledge-image-v5',
            kind: 'chunk',
            filters: mutatingFilters,
            search: null,
            limit: 10,
          },
          policy,
          envelope,
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session expression/i
  );
});
