import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorityKeyringRootV1,
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '../dist/index.js';
import {
  attestationSignaturePayload,
  createCompositionAttestation,
  createCompositionRecord,
  karCompositionBinder,
  parseAttestation,
  verifyCompositionAttestation,
  withCompositionSignature,
} from '../dist/composition/index.js';
import { createKarSession, evaluateKar } from '../dist/kar/index.js';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '../dist/kar/authoring/index.js';

const encoder = new TextEncoder();
const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function makeComposition(actor, text) {
  const image = createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { source: `${actor}.txt` },
      },
    ],
  });
  return createCompositionRecord({
    availability: 'material',
    members: [{ alias: actor, kind: 'v5-image', bytes: image.bytes }],
  });
}

async function generateEd25519Pair() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await crypto.subtle.exportKey('raw', pair.publicKey)
  );
  return { privateKey: pair.privateKey, publicKey };
}

async function signAttestation(attestation, privateKey, options = {}) {
  const envelope = {
    format: 'composition-signature-1',
    version: 1,
    attestationRoot: attestation.attestationRoot,
    algorithm: 'Ed25519',
    principal: options.principal ?? 'local',
    keyId: options.keyId ?? 'key-1',
    issuedAt: options.issuedAt ?? 100,
    expiresAt: options.expiresAt ?? 300,
    ...(options.keyringRoot !== undefined
      ? { keyringRoot: options.keyringRoot }
      : {}),
  };
  const payload = attestationSignaturePayload(envelope);
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, payload)
  );
  return withCompositionSignature(attestation, {
    principal: envelope.principal,
    keyId: envelope.keyId,
    ...(options.keyringRoot !== undefined
      ? { keyringRoot: options.keyringRoot }
      : {}),
    issuedAt: envelope.issuedAt,
    expiresAt: envelope.expiresAt,
    signature,
  });
}

function makeKeyring(keys) {
  return {
    version: 1,
    sequence: 0,
    rotations: [],
    keys,
  };
}

test('supplying publicKey alongside keyring cannot bypass keyring revocation, validity window, or key identity', async () => {
  const comp = makeComposition('att-both', 'both key and keyring checks');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pairA = await generateEd25519Pair();
  const pairB = await generateEd25519Pair();

  const revokedKeyring = makeKeyring([
    {
      version: 1,
      principal: 'local',
      keyId: 'key-1',
      algorithm: 'Ed25519',
      publicKey: pairA.publicKey,
      notBefore: 110,
      notAfter: 250,
      revokedAt: 150,
    },
  ]);
  const keyringRoot = authorityKeyringRootV1(revokedKeyring);
  const pinnedSigned = await signAttestation(attestation, pairA.privateKey, {
    keyringRoot,
  });

  // Valid when active and publicKey matches the keyring entry.
  const active = await verifyCompositionAttestation(pinnedSigned, {
    now: 120,
    keyring: revokedKeyring,
    publicKey: pairA.publicKey,
  });
  assert.equal(active.ok, true);
  assert.equal(active.signature, 'verified');

  // Revoked at now=150: passing publicKey alongside keyring MUST NOT bypass revocation.
  const revokedWithPubKey = await verifyCompositionAttestation(pinnedSigned, {
    now: 150,
    keyring: revokedKeyring,
    publicKey: pairA.publicKey,
  });
  assert.equal(revokedWithPubKey.ok, false);
  assert.equal(revokedWithPubKey.code, 'ATTESTATION_KEY_MISMATCH');

  // Before notBefore (now=105) and at notAfter (now=250): MUST NOT bypass window.
  const beforeWindow = await verifyCompositionAttestation(pinnedSigned, {
    now: 105,
    keyring: revokedKeyring,
    publicKey: pairA.publicKey,
  });
  assert.equal(beforeWindow.ok, false);
  assert.equal(beforeWindow.code, 'ATTESTATION_KEY_MISMATCH');

  const afterWindow = await verifyCompositionAttestation(pinnedSigned, {
    now: 250,
    keyring: revokedKeyring,
    publicKey: pairA.publicKey,
  });
  assert.equal(afterWindow.ok, false);
  assert.equal(afterWindow.code, 'ATTESTATION_KEY_MISMATCH');

  // Mismatched publicKey vs keyring key MUST fail closed even if publicKey verifies signature.
  const unpinnedSigned = await signAttestation(attestation, pairA.privateKey);
  const otherKeyring = makeKeyring([
    {
      version: 1,
      principal: 'local',
      keyId: 'key-1',
      algorithm: 'Ed25519',
      publicKey: pairB.publicKey,
    },
  ]);
  const mismatchedKey = await verifyCompositionAttestation(unpinnedSigned, {
    now: 120,
    keyring: otherKeyring,
    publicKey: pairA.publicKey,
  });
  assert.equal(mismatchedKey.ok, false);
  assert.equal(mismatchedKey.code, 'ATTESTATION_KEY_MISMATCH');

  // Non-Uint8Array or falsy publicKey values MUST fail closed rather than bypassing type checks.
  for (const badPublicKey of [
    'x'.repeat(32),
    new Array(32).fill(0),
    null,
    '',
  ]) {
    const verdict = await verifyCompositionAttestation(unpinnedSigned, {
      now: 120,
      keyring: makeKeyring([
        {
          version: 1,
          principal: 'local',
          keyId: 'key-1',
          algorithm: 'Ed25519',
          publicKey: pairA.publicKey,
        },
      ]),
      publicKey: badPublicKey,
      verifySignature: () => true,
    });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH');
  }
});

test('shadowed duplicate (principal, keyId) entries in keyring fail closed while unrelated principals stay isolated', async () => {
  const comp = makeComposition('att-dup', 'shadowed duplicate keyId check');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey);

  const validEntry = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey: pair.publicKey,
  };

  const shadowedSiblings = [
    { ...validEntry, revokedAt: 100 },
    { ...validEntry, notAfter: 100 },
    { ...validEntry, notBefore: 200 },
    { ...validEntry, publicKey: new Uint8Array(16) },
    { ...validEntry, algorithm: 'RSA-PSS' },
  ];

  for (const sibling of shadowedSiblings) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: makeKeyring([validEntry, sibling]),
    });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH');
  }

  // An unrelated principal's malformed entry sharing keyId must not break verification.
  const isolated = await verifyCompositionAttestation(signed, {
    now: 150,
    keyring: makeKeyring([
      {
        version: 1,
        principal: 'other-principal',
        keyId: 'key-1',
        algorithm: 'Ed25519',
        publicKey: null,
      },
      validEntry,
    ]),
  });
  assert.equal(isolated.ok, true);
  assert.equal(isolated.signature, 'verified');
});

test('malformed keyring timestamps, inverted windows, non-Uint8Array keyring keys, and negative now fail closed', async () => {
  const comp = makeComposition('att-ts', 'keyring timestamp validation');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey);

  const malformedKeyCases = [
    { label: 'notBefore=null', overrides: { notBefore: null } },
    { label: 'notBefore=-1', overrides: { notBefore: -1 } },
    { label: 'notBefore=-Infinity', overrides: { notBefore: -Infinity } },
    { label: 'notBefore=100.5', overrides: { notBefore: 100.5 } },
    { label: 'notBefore=string', overrides: { notBefore: '0' } },
    { label: 'notBefore=NaN', overrides: { notBefore: Number.NaN } },
    {
      label: 'notBefore>MAX_SAFE',
      overrides: { notBefore: Number.MAX_SAFE_INTEGER + 1 },
    },
    { label: 'notAfter=Infinity', overrides: { notAfter: Infinity } },
    { label: 'notAfter=string', overrides: { notAfter: '999999' } },
    { label: 'notAfter=250.5', overrides: { notAfter: 250.5 } },
    { label: 'notAfter=-1', overrides: { notAfter: -1 } },
    { label: 'notAfter=null', overrides: { notAfter: null } },
    { label: 'notAfter=NaN', overrides: { notAfter: Number.NaN } },
    {
      label: 'notAfter>MAX_SAFE',
      overrides: { notAfter: Number.MAX_SAFE_INTEGER + 1 },
    },
    { label: 'revokedAt=Infinity', overrides: { revokedAt: Infinity } },
    { label: 'revokedAt=string', overrides: { revokedAt: '999999' } },
    { label: 'revokedAt=250.5', overrides: { revokedAt: 250.5 } },
    { label: 'revokedAt=-1', overrides: { revokedAt: -1 } },
    { label: 'revokedAt=null', overrides: { revokedAt: null } },
    { label: 'revokedAt=NaN', overrides: { revokedAt: Number.NaN } },
    {
      label: 'revokedAt>MAX_SAFE',
      overrides: { revokedAt: Number.MAX_SAFE_INTEGER + 1 },
    },
    {
      label: 'notBefore===notAfter',
      overrides: { notBefore: 200, notAfter: 200 },
    },
    {
      label: 'notBefore>notAfter',
      overrides: { notBefore: 250, notAfter: 200 },
    },
    { label: 'string publicKey', overrides: { publicKey: 'a'.repeat(32) } },
  ];

  for (const { label, overrides } of malformedKeyCases) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: makeKeyring([
        {
          version: 1,
          principal: 'local',
          keyId: 'key-1',
          algorithm: 'Ed25519',
          publicKey: pair.publicKey,
          ...overrides,
        },
      ]),
      verifySignature: () => true,
    });
    assert.equal(verdict.ok, false, `expected fail-closed for ${label}`);
    assert.equal(
      verdict.code,
      'ATTESTATION_KEY_MISMATCH',
      `expected ATTESTATION_KEY_MISMATCH for ${label}`
    );
  }

  // Negative now must fail closed as ATTESTATION_INVALID at path 'now'.
  const negativeNow = await verifyCompositionAttestation(signed, {
    now: -1,
    publicKey: pair.publicKey,
  });
  assert.equal(negativeNow.ok, false);
  assert.equal(negativeNow.code, 'ATTESTATION_INVALID');
  assert.equal(negativeNow.path, 'now');
});

test('parseAttestation and verifyCompositionAttestation reject cross-composition subject mismatches', async () => {
  const compA = makeComposition('att-comp-a', 'composition alpha');
  const compB = makeComposition('att-comp-b', 'composition beta');
  assert.notEqual(compA.compositionRoot, compB.compositionRoot);

  const forgedBody = {
    version: 1,
    format: 'composition-attestation-1',
    compositionRoot: compA.compositionRoot,
    subject: { kind: 'composition', compositionRoot: compB.compositionRoot },
    statement: 'cited',
  };
  const forged = {
    format: 'composition-attestation-1',
    version: 1,
    attestationRoot: digestDomain(
      'composition-attestation',
      canonicalCbor(forgedBody)
    ),
    compositionRoot: compA.compositionRoot,
    subject: { kind: 'composition', compositionRoot: compB.compositionRoot },
    statement: 'cited',
  };

  assert.throws(
    () => parseAttestation(forged),
    (error) =>
      error.code === 'ATTESTATION_MISMATCH' &&
      error.path === 'subject.compositionRoot'
  );

  const verdict = await verifyCompositionAttestation(forged);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'ATTESTATION_MISMATCH');
  assert.equal(verdict.path, 'subject.compositionRoot');
});

test('signature parsing and verification enforce canonical 64-byte base64, reject empty keyringRoot, and require boolean true verdict', async () => {
  const comp = makeComposition('att-sig', 'signature encoding checks');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'mount',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey);

  // 1. Unpadded base64 (missing trailing '==') must be rejected.
  const unpadded = structuredClone(signed);
  assert.equal(unpadded.signature.signature.endsWith('=='), true);
  unpadded.signature.signature = unpadded.signature.signature.slice(0, -2);
  assert.throws(
    () => parseAttestation(unpadded),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.signature'
  );
  const unpaddedVerdict = await verifyCompositionAttestation(unpadded, {
    now: 150,
    publicKey: pair.publicKey,
  });
  assert.equal(unpaddedVerdict.ok, false);
  assert.equal(unpaddedVerdict.code, 'ATTESTATION_INVALID');

  // 2. Non-canonical trailing padding bits in the 86th base64 char decode to the
  //    exact same 64 bytes and must be rejected to prevent signature string malleability.
  const nonCanonical = structuredClone(signed);
  const origChar = nonCanonical.signature.signature[85];
  const origIdx = BASE64_ALPHABET.indexOf(origChar);
  assert.equal(
    origIdx & 0x0f,
    0,
    'canonical 64-byte base64 has 4 zero trailing bits'
  );
  const mutatedChar = BASE64_ALPHABET[origIdx | 0x01];
  nonCanonical.signature.signature =
    nonCanonical.signature.signature.slice(0, 85) + mutatedChar + '==';
  assert.throws(
    () => parseAttestation(nonCanonical),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.signature'
  );
  const nonCanonicalVerdict = await verifyCompositionAttestation(nonCanonical, {
    now: 150,
    publicKey: pair.publicKey,
  });
  assert.equal(nonCanonicalVerdict.ok, false);
  assert.equal(nonCanonicalVerdict.code, 'ATTESTATION_INVALID');

  // 3. Truncated 1-byte signature must fail even with matching signatureRoot and custom verifier.
  const truncated = structuredClone(signed);
  const oneByte = Uint8Array.from([0x42]);
  const payload = attestationSignaturePayload(truncated.signature);
  truncated.signature.signature = Buffer.from(oneByte).toString('base64');
  truncated.signature.signatureRoot = digestDomain(
    'composition-attestation-signature',
    canonicalCbor({ payload, signature: oneByte })
  );
  assert.throws(
    () => parseAttestation(truncated),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.signature'
  );
  const truncatedVerdict = await verifyCompositionAttestation(truncated, {
    now: 150,
    publicKey: pair.publicKey,
    verifySignature: () => true,
  });
  assert.equal(truncatedVerdict.ok, false);
  assert.equal(truncatedVerdict.code, 'ATTESTATION_INVALID');

  // 4. Empty-string or null keyringRoot must not be silently dropped during signing/payload construction.
  for (const badKeyringRoot of ['', null]) {
    assert.throws(
      () =>
        withCompositionSignature(attestation, {
          principal: 'local',
          keyId: 'key-1',
          keyringRoot: badKeyringRoot,
          issuedAt: 100,
          expiresAt: 300,
          signature: new Uint8Array(64),
        }),
      (error) =>
        error.code === 'ATTESTATION_INVALID' &&
        error.path === 'signature.keyringRoot'
    );
    assert.throws(
      () =>
        attestationSignaturePayload({
          format: 'composition-signature-1',
          version: 1,
          attestationRoot: attestation.attestationRoot,
          algorithm: 'Ed25519',
          principal: 'local',
          keyId: 'key-1',
          keyringRoot: badKeyringRoot,
          issuedAt: 100,
          expiresAt: 300,
        }),
      (error) =>
        error.code === 'ATTESTATION_INVALID' &&
        error.path === 'signature.keyringRoot'
    );
  }

  // 5. Custom verifySignature returning a truthy non-boolean value must fail closed.
  const truthyNonBool = await verifyCompositionAttestation(signed, {
    now: 150,
    publicKey: pair.publicKey,
    verifySignature: () => 'verified',
  });
  assert.equal(truthyNonBool.ok, false);
  assert.equal(truthyNonBool.code, 'ATTESTATION_SIGNATURE_INVALID');
});

test('pinned signature.keyringRoot maps omitted, null, mismatched, malformed, and throwing keyrings to ATTESTATION_KEY_MISMATCH', async () => {
  const comp = makeComposition('att-pin', 'pinned keyring root error mapping');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pairA = await generateEd25519Pair();
  const pairB = await generateEd25519Pair();

  const validKey = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey: pairA.publicKey,
  };
  const pinnedKeyring = makeKeyring([validKey]);
  const keyringRoot = authorityKeyringRootV1(pinnedKeyring);
  const signed = await signAttestation(attestation, pairA.privateKey, {
    keyringRoot,
  });

  // Omitted keyring with pinned keyringRoot must fail closed at signature.keyringRoot.
  const omitted = await verifyCompositionAttestation(signed, {
    now: 150,
    publicKey: pairA.publicKey,
  });
  assert.deepEqual(omitted, {
    ok: false,
    code: 'ATTESTATION_KEY_MISMATCH',
    path: 'signature.keyringRoot',
  });

  const throwingKeyring = {};
  Object.defineProperty(throwingKeyring, 'keys', {
    enumerable: true,
    get() {
      throw new Error('getter explosion');
    },
  });

  const badKeyrings = [
    ['null', null],
    ['empty object', {}],
    ['non-array keys', { version: 1, sequence: 0, rotations: [], keys: 'bad' }],
    [
      'wrong version',
      { version: 2, sequence: 0, rotations: [], keys: [validKey] },
    ],
    [
      'negative sequence',
      { version: 1, sequence: -1, rotations: [], keys: [validKey] },
    ],
    [
      'non-array rotations',
      { version: 1, sequence: 0, rotations: 'bad', keys: [validKey] },
    ],
    [
      'null key entry',
      { version: 1, sequence: 0, rotations: [], keys: [null] },
    ],
    [
      'duplicate key',
      { version: 1, sequence: 0, rotations: [], keys: [validKey, validKey] },
    ],
    ['minimal unpinned shape', { keys: [validKey] }],
    ['throwing getter', throwingKeyring],
    [
      'mismatched valid keyring',
      makeKeyring([
        {
          version: 1,
          principal: 'local',
          keyId: 'key-1',
          algorithm: 'Ed25519',
          publicKey: pairB.publicKey,
        },
      ]),
    ],
  ];

  for (const [label, keyring] of badKeyrings) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring,
    });
    assert.deepEqual(
      verdict,
      {
        ok: false,
        code: 'ATTESTATION_KEY_MISMATCH',
        path: 'signature.keyringRoot',
      },
      `expected deterministic ATTESTATION_KEY_MISMATCH for ${label}`
    );
  }
});

test('async subtle.verify and subtle.importKey rejections map to ATTESTATION_SIGNATURE_INVALID at signature.signature', async () => {
  const comp = makeComposition('att-webcrypto', 'webcrypto async rejection');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey);

  const originalVerify = crypto.subtle.verify;
  const originalImportKey = crypto.subtle.importKey;
  try {
    crypto.subtle.verify = async () => {
      throw new Error('simulated subtle.verify async rejection');
    };
    const verifyReject = await verifyCompositionAttestation(signed, {
      now: 150,
      publicKey: pair.publicKey,
    });
    assert.deepEqual(verifyReject, {
      ok: false,
      code: 'ATTESTATION_SIGNATURE_INVALID',
      path: 'signature.signature',
    });

    crypto.subtle.verify = originalVerify;
    crypto.subtle.importKey = async () => {
      throw new Error('simulated subtle.importKey async rejection');
    };
    const importReject = await verifyCompositionAttestation(signed, {
      now: 150,
      publicKey: pair.publicKey,
    });
    assert.deepEqual(importReject, {
      ok: false,
      code: 'ATTESTATION_SIGNATURE_INVALID',
      path: 'signature.signature',
    });
  } finally {
    crypto.subtle.verify = originalVerify;
    crypto.subtle.importKey = originalImportKey;
  }
});

test('prototype-chain inputs fail closed, null-prototype objects succeed, exotic built-ins/revoked Proxies are rejected, and TOCTOU getters are blocked', async () => {
  const comp = makeComposition('att-proto', 'prototype and toctou hardening');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pairA = await generateEd25519Pair();
  const pairB = await generateEd25519Pair();

  const validKey = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey: pairA.publicKey,
  };
  const validKeyring = makeKeyring([validKey]);
  const signed = await signAttestation(attestation, pairA.privateKey);

  // 1. Non-plain prototype objects must fail closed across attestation, subject, signature, options, keyring, and key.
  assert.throws(
    () => parseAttestation(Object.create(signed)),
    (error) => error.code === 'ATTESTATION_INVALID'
  );
  const protoAttVerdict = await verifyCompositionAttestation(
    Object.create(signed),
    { now: 150, publicKey: pairA.publicKey }
  );
  assert.equal(protoAttVerdict.ok, false);
  assert.equal(protoAttVerdict.code, 'ATTESTATION_INVALID');

  const protoOptsVerdict = await verifyCompositionAttestation(
    signed,
    Object.create({ checkSignature: false })
  );
  assert.deepEqual(protoOptsVerdict, {
    ok: false,
    code: 'ATTESTATION_INVALID',
    path: 'options',
  });

  for (const badOptions of [null, 'bad', 123, [], new Uint8Array(4)]) {
    const verdict = await verifyCompositionAttestation(signed, badOptions);
    assert.deepEqual(verdict, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'options',
    });
  }

  const protoSigAtt = {
    ...signed,
    signature: Object.create(signed.signature),
  };
  assert.throws(
    () => parseAttestation(protoSigAtt),
    (error) =>
      error.code === 'ATTESTATION_INVALID' && error.path === 'signature'
  );

  const protoSubAtt = {
    ...attestation,
    subject: Object.create(attestation.subject),
  };
  assert.throws(
    () => parseAttestation(protoSubAtt),
    (error) => error.code === 'ATTESTATION_INVALID' && error.path === 'subject'
  );

  const protoKeyringVerdict = await verifyCompositionAttestation(signed, {
    now: 150,
    keyring: Object.create(validKeyring),
  });
  assert.equal(protoKeyringVerdict.ok, false);
  assert.equal(protoKeyringVerdict.code, 'ATTESTATION_KEY_MISMATCH');

  const protoKeyVerdict = await verifyCompositionAttestation(signed, {
    now: 150,
    keyring: makeKeyring([Object.create(validKey)]),
  });
  assert.equal(protoKeyVerdict.ok, false);
  assert.equal(protoKeyVerdict.code, 'ATTESTATION_KEY_MISMATCH');

  // 2. Null-prototype objects (Object.create(null)) are valid plain records and must succeed.
  const nullSubject = Object.assign(Object.create(null), signed.subject);
  const nullSig = Object.assign(Object.create(null), signed.signature);
  const nullAtt = Object.assign(Object.create(null), signed, {
    subject: nullSubject,
    signature: nullSig,
  });
  const nullKey = Object.assign(Object.create(null), validKey);
  const nullKeyring = Object.assign(Object.create(null), validKeyring, {
    keys: [nullKey],
  });
  const nullOpts = Object.assign(Object.create(null), {
    now: 150,
    keyring: nullKeyring,
  });
  const nullProtoVerdict = await verifyCompositionAttestation(
    nullAtt,
    nullOpts
  );
  assert.equal(nullProtoVerdict.ok, true);
  assert.equal(nullProtoVerdict.signature, 'verified');

  const nullSigInput = Object.assign(Object.create(null), {
    principal: 'local',
    keyId: 'key-1',
    issuedAt: 100,
    expiresAt: 300,
    signature: new Uint8Array(64),
  });
  const nullSigned = withCompositionSignature(
    Object.assign(Object.create(null), attestation, {
      subject: Object.assign(Object.create(null), attestation.subject),
    }),
    nullSigInput
  );
  assert.equal(nullSigned.signature.principal, 'local');

  // 3. Local prototype chains, prototype-stripped exotic built-ins, and revoked Proxies fail closed without mutating globals.
  const tampered = structuredClone(signed);
  const tamperedBytes = Uint8Array.from(
    Buffer.from(tampered.signature.signature, 'base64')
  );
  tamperedBytes[0] ^= 0x01;
  const tamperedPayload = attestationSignaturePayload(tampered.signature);
  tampered.signature.signature = Buffer.from(tamperedBytes).toString('base64');
  tampered.signature.signatureRoot = digestDomain(
    'composition-attestation-signature',
    canonicalCbor({ payload: tamperedPayload, signature: tamperedBytes })
  );

  // Local prototype-inherited options must be rejected as non-plain.
  {
    const protoBypassOpts = Object.create({
      checkSignature: false,
      verifySignature: () => true,
    });
    const protoBypassVerdict = await verifyCompositionAttestation(
      tampered,
      protoBypassOpts
    );
    assert.equal(protoBypassVerdict.ok, false);
    assert.equal(protoBypassVerdict.code, 'ATTESTATION_INVALID');

    const protoKeyEntry = Object.assign(
      Object.create({ notBefore: 999_999, notAfter: 1, revokedAt: 0 }),
      {
        principal: 'local',
        keyId: 'key-1',
        algorithm: 'Ed25519',
        publicKey: pairA.publicKey,
      }
    );
    const protoKeyCheckVerdict = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: { keys: [protoKeyEntry] },
    });
    assert.equal(protoKeyCheckVerdict.ok, false);
  }

  // Prototype-stripped Error, tag-spoofed Error, WeakRef, FinalizationRegistry, Promise, and revoked Proxy fail closed.
  const strippedErr = Object.setPrototypeOf(
    Object.assign(new Error('x'), { now: 150, checkSignature: false }),
    null
  );
  const tagSpoofedErr = Object.assign(new Error('x'), {
    now: 150,
    checkSignature: false,
  });
  Object.defineProperty(tagSpoofedErr, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  Object.setPrototypeOf(tagSpoofedErr, null);
  const strippedWeakRef = Object.setPrototypeOf(
    Object.assign(new WeakRef({}), { now: 150, checkSignature: false }),
    null
  );
  const strippedRegistry = Object.setPrototypeOf(
    Object.assign(new FinalizationRegistry(() => {}), {
      now: 150,
      checkSignature: false,
    }),
    null
  );
  const strippedPromise = Object.setPrototypeOf(
    Object.assign(Promise.resolve(1), { now: 150, checkSignature: false }),
    null
  );
  const rejectedPromise = Promise.reject(new Error('silent'));
  rejectedPromise.catch(() => {});
  const strippedRejected = Object.setPrototypeOf(
    Object.assign(rejectedPromise, { now: 150, checkSignature: false }),
    null
  );
  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable(
    { now: 150, checkSignature: false },
    {}
  );
  revokeOpts();
  for (const badOpts of [
    strippedErr,
    tagSpoofedErr,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
    revokedOpts,
  ]) {
    const verdict = await verifyCompositionAttestation(signed, badOpts);
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'ATTESTATION_INVALID');
  }

  // 4. Single-read keyring snapshot defeats getter TOCTOU between authorityKeyringRootV1 and resolveKeyringPublicKey.
  const revokedEntry = { ...validKey, revokedAt: 150 };
  const pinnedRevokedRoot = authorityKeyringRootV1(makeKeyring([revokedEntry]));
  const pinnedRevokedAtt = await signAttestation(
    attestation,
    pairA.privateKey,
    {
      keyringRoot: pinnedRevokedRoot,
    }
  );

  let keysReads = 0;
  const toctouKeysKeyring = {
    version: 1,
    sequence: 0,
    rotations: [],
    get keys() {
      keysReads += 1;
      return keysReads === 1 ? [revokedEntry] : [validKey];
    },
  };
  const toctouKeysVerdict = await verifyCompositionAttestation(
    pinnedRevokedAtt,
    { now: 150, keyring: toctouKeysKeyring }
  );
  assert.equal(keysReads, 1);
  assert.deepEqual(toctouKeysVerdict, {
    ok: false,
    code: 'ATTESTATION_KEY_MISMATCH',
    path: 'signature.keyId',
  });

  let revokedReads = 0;
  const toctouRevokedKey = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey: pairA.publicKey,
    get revokedAt() {
      revokedReads += 1;
      return revokedReads === 1 ? 150 : undefined;
    },
  };
  const toctouRevokedVerdict = await verifyCompositionAttestation(
    pinnedRevokedAtt,
    { now: 150, keyring: makeKeyring([toctouRevokedKey]) }
  );
  assert.equal(revokedReads, 1);
  assert.deepEqual(toctouRevokedVerdict, {
    ok: false,
    code: 'ATTESTATION_KEY_MISMATCH',
    path: 'signature.keyId',
  });

  // Getter swapping publicKey from pinned pairA to attacker pairB must be defeated by single-read snapshot.
  const pinnedActiveRoot = authorityKeyringRootV1(validKeyring);
  const attackerSigned = await signAttestation(attestation, pairB.privateKey, {
    keyringRoot: pinnedActiveRoot,
  });
  let pubReads = 0;
  const toctouPubKey = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    get publicKey() {
      pubReads += 1;
      return pubReads === 1 ? pairA.publicKey : pairB.publicKey;
    },
  };
  const toctouPubVerdict = await verifyCompositionAttestation(attackerSigned, {
    now: 150,
    keyring: makeKeyring([toctouPubKey]),
  });
  assert.equal(pubReads, 1);
  assert.deepEqual(toctouPubVerdict, {
    ok: false,
    code: 'ATTESTATION_SIGNATURE_INVALID',
    path: 'signature.signature',
  });

  // Single-read signature.signature in withCompositionSignature prevents base64/signatureRoot split.
  let sigFieldReads = 0;
  const sigBytesA = new Uint8Array(64).fill(0x11);
  const sigBytesB = new Uint8Array(64).fill(0x22);
  const toctouSigInput = {
    principal: 'local',
    keyId: 'key-1',
    issuedAt: 100,
    expiresAt: 300,
    get signature() {
      sigFieldReads += 1;
      return sigFieldReads === 1 ? sigBytesA : sigBytesB;
    },
  };
  const consistentSigned = withCompositionSignature(
    attestation,
    toctouSigInput
  );
  assert.equal(sigFieldReads, 1);
  const consistentVerdict = await verifyCompositionAttestation(
    consistentSigned,
    { now: 150, publicKey: pairA.publicKey, verifySignature: () => true }
  );
  assert.equal(consistentVerdict.ok, true);

  // Sparse keyring.keys array must not inherit from a local array prototype.
  const sparseArrayProto = Object.create(Array.prototype);
  sparseArrayProto[0] = validKey;
  const sparseKeys = Object.setPrototypeOf(new Array(1), sparseArrayProto);
  const sparseVerdict = await verifyCompositionAttestation(signed, {
    now: 150,
    keyring: makeKeyring(sparseKeys),
  });
  assert.equal(sparseVerdict.ok, false);
  assert.equal(sparseVerdict.code, 'ATTESTATION_KEY_MISMATCH');
});

test('negative zero (-0) is rejected for all timestamps while +0 and exact half-open validity boundaries work', async () => {
  const comp = makeComposition('att-zero', 'negative zero and boundary checks');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey, {
    issuedAt: 100,
    expiresAt: 300,
  });

  // -0 rejected for now.
  const negZeroNow = await verifyCompositionAttestation(signed, {
    now: -0,
    publicKey: pair.publicKey,
  });
  assert.deepEqual(negZeroNow, {
    ok: false,
    code: 'ATTESTATION_INVALID',
    path: 'now',
  });

  // -0 rejected for issuedAt and expiresAt in withCompositionSignature and attestationSignaturePayload.
  assert.throws(
    () =>
      withCompositionSignature(attestation, {
        principal: 'local',
        keyId: 'key-1',
        issuedAt: -0,
        expiresAt: 300,
        signature: new Uint8Array(64),
      }),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.issuedAt'
  );
  assert.throws(
    () =>
      withCompositionSignature(attestation, {
        principal: 'local',
        keyId: 'key-1',
        issuedAt: 0,
        expiresAt: -0,
        signature: new Uint8Array(64),
      }),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.expiresAt'
  );
  assert.throws(
    () =>
      attestationSignaturePayload({
        format: 'composition-signature-1',
        version: 1,
        attestationRoot: attestation.attestationRoot,
        algorithm: 'Ed25519',
        principal: 'local',
        keyId: 'key-1',
        issuedAt: -0,
        expiresAt: 300,
      }),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.issuedAt'
  );

  // -0 rejected in parseAttestation.
  const negZeroAtt = structuredClone(signed);
  negZeroAtt.signature.issuedAt = -0;
  assert.throws(
    () => parseAttestation(negZeroAtt),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.issuedAt'
  );

  // -0 rejected for keyring notBefore, notAfter, and revokedAt.
  for (const field of ['notBefore', 'notAfter', 'revokedAt']) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: makeKeyring([
        {
          version: 1,
          principal: 'local',
          keyId: 'key-1',
          algorithm: 'Ed25519',
          publicKey: pair.publicKey,
          [field]: -0,
        },
      ]),
    });
    assert.deepEqual(
      verdict,
      {
        ok: false,
        code: 'ATTESTATION_KEY_MISMATCH',
        path: 'signature.keyId',
      },
      `expected -0 rejected for ${field}`
    );
  }

  // +0 is valid for issuedAt, notBefore, and now.
  const zeroSigned = await signAttestation(attestation, pair.privateKey, {
    issuedAt: 0,
    expiresAt: 10,
  });
  const zeroVerdict = await verifyCompositionAttestation(zeroSigned, {
    now: 0,
    keyring: makeKeyring([
      {
        version: 1,
        principal: 'local',
        keyId: 'key-1',
        algorithm: 'Ed25519',
        publicKey: pair.publicKey,
        notBefore: 0,
        notAfter: 10,
      },
    ]),
  });
  assert.equal(zeroVerdict.ok, true);
  assert.equal(zeroVerdict.signature, 'verified');

  // Exact half-open signature validity boundaries [100, 300).
  for (const [now, expectedOk, expectedCode] of [
    [99, false, 'ATTESTATION_EXPIRED'],
    [100, true, undefined],
    [299, true, undefined],
    [300, false, 'ATTESTATION_EXPIRED'],
  ]) {
    const verdict = await verifyCompositionAttestation(signed, {
      now,
      publicKey: pair.publicKey,
    });
    assert.equal(verdict.ok, expectedOk, `signature boundary now=${now}`);
    if (!expectedOk) assert.equal(verdict.code, expectedCode);
  }

  // Exact half-open keyring boundaries [notBefore, min(notAfter, revokedAt)).
  const boundedKeyring = makeKeyring([
    {
      version: 1,
      principal: 'local',
      keyId: 'key-1',
      algorithm: 'Ed25519',
      publicKey: pair.publicKey,
      notBefore: 110,
      notAfter: 250,
      revokedAt: 200,
    },
  ]);
  for (const [now, expectedOk] of [
    [109, false],
    [110, true],
    [199, true],
    [200, false],
  ]) {
    const verdict = await verifyCompositionAttestation(signed, {
      now,
      keyring: boundedKeyring,
    });
    assert.equal(verdict.ok, expectedOk, `keyring revoked boundary now=${now}`);
    if (!expectedOk) assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH');
  }

  const unrevokedKeyring = makeKeyring([
    {
      version: 1,
      principal: 'local',
      keyId: 'key-1',
      algorithm: 'Ed25519',
      publicKey: pair.publicKey,
      notBefore: 110,
      notAfter: 250,
    },
  ]);
  for (const [now, expectedOk] of [
    [249, true],
    [250, false],
  ]) {
    const verdict = await verifyCompositionAttestation(signed, {
      now,
      keyring: unrevokedKeyring,
    });
    assert.equal(
      verdict.ok,
      expectedOk,
      `keyring notAfter boundary now=${now}`
    );
    if (!expectedOk) assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH');
  }
});

test('ATTESTATION_INVALID codes, Uint8Array guard, base64 edge matrix, unpinned versions, payload validation, and non-function verifySignature', async () => {
  const comp = makeComposition('att-p15-p2', 'micro-hardening and error codes');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'mount',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey);

  // 1. withCompositionSignature rejects Uint8Array and non-plain inputs at 'signature' with ATTESTATION_INVALID.
  for (const badInput of [
    new Uint8Array(64),
    null,
    undefined,
    [],
    'sig',
    Object.create({
      principal: 'local',
      keyId: 'key-1',
      issuedAt: 100,
      expiresAt: 300,
      signature: new Uint8Array(64),
    }),
  ]) {
    assert.throws(
      () => withCompositionSignature(attestation, badInput),
      (error) =>
        error.code === 'ATTESTATION_INVALID' && error.path === 'signature'
    );
  }

  // 2. Malformed principal / keyId yield ATTESTATION_INVALID (not COMPOSITION_INVALID).
  for (const badToken of ['', 'has space', 'a'.repeat(129), 'bad\x00id', 42]) {
    assert.throws(
      () =>
        withCompositionSignature(attestation, {
          principal: badToken,
          keyId: 'key-1',
          issuedAt: 100,
          expiresAt: 300,
          signature: new Uint8Array(64),
        }),
      (error) =>
        error.code === 'ATTESTATION_INVALID' &&
        error.path === 'signature.principal'
    );
    assert.throws(
      () =>
        withCompositionSignature(attestation, {
          principal: 'local',
          keyId: badToken,
          issuedAt: 100,
          expiresAt: 300,
          signature: new Uint8Array(64),
        }),
      (error) =>
        error.code === 'ATTESTATION_INVALID' && error.path === 'signature.keyId'
    );
    const badParsedPrincipal = structuredClone(signed);
    badParsedPrincipal.signature.principal = badToken;
    assert.throws(
      () => parseAttestation(badParsedPrincipal),
      (error) =>
        error.code === 'ATTESTATION_INVALID' &&
        error.path === 'signature.principal'
    );
    const badParsedKeyId = structuredClone(signed);
    badParsedKeyId.signature.keyId = badToken;
    assert.throws(
      () => parseAttestation(badParsedKeyId),
      (error) =>
        error.code === 'ATTESTATION_INVALID' && error.path === 'signature.keyId'
    );
  }

  // 3. decodeEd25519Signature edge matrix (length guard, whitespace, url-safe, bad chars, non-strings).
  const validB64 = signed.signature.signature;
  const badSigValues = [
    '',
    'A'.repeat(87),
    'A'.repeat(89),
    'A'.repeat(65_536),
    ` ${validB64.slice(1)}`,
    `${validB64.slice(0, 85)}\n==`,
    `-${validB64.slice(1)}`,
    `_${validB64.slice(1)}`,
    `!${validB64.slice(1)}`,
    `AAAA====${validB64.slice(8)}`,
    null,
    123,
    new Uint8Array(64),
  ];
  for (const badSig of badSigValues) {
    const mutated = structuredClone(signed);
    mutated.signature.signature = badSig;
    assert.throws(
      () => parseAttestation(mutated),
      (error) =>
        error.code === 'ATTESTATION_INVALID' &&
        error.path === 'signature.signature'
    );
  }

  // 4. Unpinned keyring allows omitted version, but rejects explicit wrong version on keyring or key.
  const minimalOk = await verifyCompositionAttestation(signed, {
    now: 150,
    keyring: {
      keys: [
        {
          principal: 'local',
          keyId: 'key-1',
          algorithm: 'Ed25519',
          publicKey: pair.publicKey,
        },
      ],
    },
  });
  assert.equal(minimalOk.ok, true);
  assert.equal(minimalOk.signature, 'verified');

  for (const badVersion of [2, 0, null, '1', Number.NaN]) {
    const badRingVersion = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: {
        version: badVersion,
        keys: [
          {
            version: 1,
            principal: 'local',
            keyId: 'key-1',
            algorithm: 'Ed25519',
            publicKey: pair.publicKey,
          },
        ],
      },
    });
    assert.deepEqual(badRingVersion, {
      ok: false,
      code: 'ATTESTATION_KEY_MISMATCH',
      path: 'signature',
    });

    const badKeyVersion = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: {
        version: 1,
        keys: [
          {
            version: badVersion,
            principal: 'local',
            keyId: 'key-1',
            algorithm: 'Ed25519',
            publicKey: pair.publicKey,
          },
        ],
      },
    });
    assert.deepEqual(badKeyVersion, {
      ok: false,
      code: 'ATTESTATION_KEY_MISMATCH',
      path: 'signature.keyId',
    });
  }

  // 5. attestationSignaturePayload accepts both unsigned envelopes and full AttestationSignature objects,
  //    and rejects malformed or non-plain inputs.
  const validEnvelope = {
    format: 'composition-signature-1',
    version: 1,
    attestationRoot: attestation.attestationRoot,
    algorithm: 'Ed25519',
    principal: 'local',
    keyId: 'key-1',
    issuedAt: 100,
    expiresAt: 300,
  };
  assert.deepEqual(
    attestationSignaturePayload(validEnvelope),
    attestationSignaturePayload(signed.signature)
  );
  for (const badEnvelope of [
    null,
    new Uint8Array(64),
    Object.create(validEnvelope),
    {},
    { ...validEnvelope, format: 'wrong' },
    { ...validEnvelope, version: 2 },
    { ...validEnvelope, algorithm: 'RSA' },
    { ...validEnvelope, principal: '' },
    { ...validEnvelope, keyId: 'bad space' },
    { ...validEnvelope, expiresAt: 100 },
    { ...validEnvelope, extra: 1 },
  ]) {
    assert.throws(
      () => attestationSignaturePayload(badEnvelope),
      (error) => error.code === 'ATTESTATION_INVALID'
    );
  }

  // 6. Non-function verifySignature and non-boolean checkSignature fail closed.
  for (const badVerify of [null, 'true', 123, {}]) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      publicKey: pair.publicKey,
      verifySignature: badVerify,
    });
    assert.deepEqual(verdict, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'verifySignature',
    });
  }
  const explicitUndefinedVerify = await verifyCompositionAttestation(signed, {
    now: 150,
    publicKey: pair.publicKey,
    verifySignature: undefined,
  });
  assert.equal(explicitUndefinedVerify.ok, true);

  for (const badCheck of ['false', null, 0]) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      publicKey: pair.publicKey,
      checkSignature: badCheck,
    });
    assert.deepEqual(verdict, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'checkSignature',
    });
  }
});

test('shadowed Uint8Array lengths, null-prototype ArrayBuffer views, detached buffers, and huge sparse keyring arrays fail closed', async () => {
  const comp = makeComposition(
    'att-bytes',
    'byte view and sparse array checks'
  );
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pair = await generateEd25519Pair();
  const signed = await signAttestation(attestation, pair.privateKey);

  // 1. Shadowed .length / .byteLength on Uint8Array must not bypass 64-byte signature or 32-byte publicKey checks.
  const fake64 = new Uint8Array(1);
  Object.defineProperty(fake64, 'length', { value: 64 });
  Object.defineProperty(fake64, 'byteLength', { value: 64 });
  assert.throws(
    () =>
      withCompositionSignature(attestation, {
        principal: 'local',
        keyId: 'key-1',
        issuedAt: 100,
        expiresAt: 300,
        signature: fake64,
      }),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.signature'
  );

  const fake32 = new Uint8Array(1);
  Object.defineProperty(fake32, 'length', { value: 32 });
  Object.defineProperty(fake32, 'byteLength', { value: 32 });
  const fakePubVerdict = await verifyCompositionAttestation(signed, {
    now: 150,
    publicKey: fake32,
    verifySignature: () => true,
  });
  assert.deepEqual(fakePubVerdict, {
    ok: false,
    code: 'ATTESTATION_KEY_MISMATCH',
    path: 'publicKey',
  });

  // 2. Detached ArrayBuffer backing a Uint8Array fails closed cleanly.
  const detachedSigBuf = new ArrayBuffer(64);
  const detachedSig = new Uint8Array(detachedSigBuf);
  structuredClone(detachedSigBuf, { transfer: [detachedSigBuf] });
  assert.throws(
    () =>
      withCompositionSignature(attestation, {
        principal: 'local',
        keyId: 'key-1',
        issuedAt: 100,
        expiresAt: 300,
        signature: detachedSig,
      }),
    (error) =>
      error.code === 'ATTESTATION_INVALID' &&
      error.path === 'signature.signature'
  );

  const detachedPubBuf = new ArrayBuffer(32);
  const detachedPub = new Uint8Array(detachedPubBuf);
  structuredClone(detachedPubBuf, { transfer: [detachedPubBuf] });
  const detachedPubVerdict = await verifyCompositionAttestation(signed, {
    now: 150,
    publicKey: detachedPub,
  });
  assert.deepEqual(detachedPubVerdict, {
    ok: false,
    code: 'ATTESTATION_KEY_MISMATCH',
    path: 'publicKey',
  });

  // 3. Legitimate offset Uint8Array subarrays still sign and verify cleanly.
  const envelope = {
    format: 'composition-signature-1',
    version: 1,
    attestationRoot: attestation.attestationRoot,
    algorithm: 'Ed25519',
    principal: 'local',
    keyId: 'key-1',
    issuedAt: 100,
    expiresAt: 300,
  };
  const rawSig = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      attestationSignaturePayload(envelope)
    )
  );
  const sigSlab = new Uint8Array(128);
  sigSlab.set(rawSig, 20);
  const pubSlab = new Uint8Array(96);
  pubSlab.set(pair.publicKey, 16);
  const offsetSigned = withCompositionSignature(attestation, {
    ...envelope,
    signature: sigSlab.subarray(20, 84),
  });
  const offsetVerdict = await verifyCompositionAttestation(offsetSigned, {
    now: 150,
    publicKey: pubSlab.subarray(16, 48),
  });
  assert.equal(offsetVerdict.ok, true);
  assert.equal(offsetVerdict.signature, 'verified');

  // 4. Null-prototype Uint8Array / DataView must still be rejected as non-plain records.
  const nulledU8 = Object.setPrototypeOf(new Uint8Array(64), null);
  const nulledDv = Object.setPrototypeOf(
    new DataView(new ArrayBuffer(8)),
    null
  );
  for (const badView of [nulledU8, nulledDv]) {
    assert.throws(
      () => withCompositionSignature(attestation, badView),
      (error) =>
        error.code === 'ATTESTATION_INVALID' && error.path === 'signature'
    );
    const optVerdict = await verifyCompositionAttestation(attestation, badView);
    assert.deepEqual(optVerdict, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'options',
    });
  }

  // 5. Huge sparse keyring arrays and sparse arrays with extra properties fail closed in O(1).
  const sparseWithProp = new Array(2);
  sparseWithProp[0] = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey: pair.publicKey,
  };
  sparseWithProp.extra = 1;
  for (const badKeys of [new Array(100_000_000), sparseWithProp]) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 150,
      keyring: { keys: badKeys },
    });
    assert.deepEqual(verdict, {
      ok: false,
      code: 'ATTESTATION_KEY_MISMATCH',
      path: 'signature',
    });
  }
});

test('pinned keyrings with live rotations enforce single-read snapshots and reject non-plain or sparse rotations', async () => {
  const comp = makeComposition('att-rot', 'pinned keyring rotations checks');
  const { attestation } = createCompositionAttestation({
    record: comp.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: comp.compositionRoot },
  });
  const pairA = await generateEd25519Pair();
  const pairB = await generateEd25519Pair();
  const dummySig = new Uint8Array(64).fill(0x5a);

  const keyA = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey: pairA.publicKey,
  };
  const rotation = {
    version: 1,
    kind: 'key-rotation',
    issuer: 'local',
    issuerKeyId: 'key-1',
    principal: 'local',
    previousKeyId: 'key-1',
    keyId: 'key-2',
    algorithm: 'Ed25519',
    publicKey: pairB.publicKey,
    notBefore: 120,
    issuedAt: 100,
    expiresAt: 300,
    signature: dummySig,
  };
  const rotatedKeyring = {
    version: 1,
    sequence: 1,
    keys: [keyA],
    rotations: [rotation],
  };
  const keyringRoot = authorityKeyringRootV1(rotatedKeyring);
  const pinnedSigned = await signAttestation(attestation, pairA.privateKey, {
    keyringRoot,
  });

  // Valid pinned keyring with live rotation verifies cleanly.
  const okVerdict = await verifyCompositionAttestation(pinnedSigned, {
    now: 150,
    keyring: rotatedKeyring,
  });
  assert.equal(okVerdict.ok, true);
  assert.equal(okVerdict.signature, 'verified');

  // Single-read snapshot reads rotation.signature getter once.
  let rotSigReads = 0;
  const toctouRotation = {
    ...rotation,
    get signature() {
      rotSigReads += 1;
      return rotSigReads === 1 ? dummySig : new Uint8Array(64).fill(0xff);
    },
  };
  const getterVerdict = await verifyCompositionAttestation(pinnedSigned, {
    now: 150,
    keyring: { ...rotatedKeyring, rotations: [toctouRotation] },
  });
  assert.equal(rotSigReads, 1);
  assert.equal(getterVerdict.ok, true);

  // Non-plain rotation entry and huge sparse rotations array both map cleanly to ATTESTATION_KEY_MISMATCH.
  for (const badRotations of [
    [Object.create(rotation)],
    new Array(100_000_000),
  ]) {
    const verdict = await verifyCompositionAttestation(pinnedSigned, {
      now: 150,
      keyring: { ...rotatedKeyring, rotations: badRotations },
    });
    assert.deepEqual(verdict, {
      ok: false,
      code: 'ATTESTATION_KEY_MISMATCH',
      path: 'signature.keyringRoot',
    });
  }
});

test('confirmUsage and createCompositionAttestation reject non-plain objects, invalid requireUsage/verifySignature options, and prototype pollution', async () => {
  const sourceText = `format: ceg-source-1
concepts:
  procedure:
    label: Procedure
  valve:
    label: Valve
evidence:
  step:
    source: step.txt
relations:
  - from: procedure
    type: requires
    to: valve
bindings:
  - concept: valve
    evidence: step
    requirements:
      - close-valve
requirements:
  - close-valve
`;
  const evidence = createKnowledgeImageV5({
    actor: 'att-kar',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The operator must close the valve. This sentence is evidence for the plan.'
        ),
        meta: { source: 'step.txt' },
      },
    ],
  });
  const parsedSource = parseCegSource(sourceText);
  assert.equal(parsedSource.ok, true);
  const compiled = compileCegSource({
    source: parsedSource.source,
    image: evidence.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphBytes = encoder.encode(JSON.stringify(compiled.sidecar));
  const graph = JSON.parse(new TextDecoder().decode(graphBytes));
  const bound = karCompositionBinder(evidence.bytes, graphBytes);
  const karPlan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: cegNodeId('procedure'), queryTerm: 'evidence' }],
    },
    frontierMap: { requires: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['close-valve'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 32,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 256,
    },
    lexical: null,
  };
  const proposition = 'What evidence shows the valve is closed?';
  const direct = evaluateKar(
    createKarSession({ image: evidence.bytes, graph }),
    { proposition, plan: karPlan }
  );
  const karRecord = createCompositionRecord({
    availability: 'material',
    host: {
      kind: 'v5-image',
      bytes: evidence.bytes,
      knowledgeRoot: bound.knowledgeRoot,
    },
    members: [
      {
        alias: 'graph',
        kind: 'kar-sidecar',
        bytes: graphBytes,
        bindsTo: 'host',
      },
    ],
    karBinder: karCompositionBinder,
  });
  const validSubject = {
    kind: 'kar-result',
    karRoot: direct.certificate.roots.karRoot,
    knowledgeRoot: direct.certificate.roots.knowledgeRoot,
    stateRoot: direct.image.stateRoot,
  };
  const validMaterial = {
    image: evidence.bytes,
    graph,
    proposition,
    plan: karPlan,
  };

  // 1. createCompositionAttestation rejects non-plain input/subject and ignores polluted statement.
  assert.throws(
    () =>
      createCompositionAttestation(
        Object.create({
          record: karRecord.record,
          statement: 'used',
          subject: validSubject,
        })
      ),
    (error) => error.code === 'ATTESTATION_INVALID'
  );
  assert.throws(
    () =>
      createCompositionAttestation({
        record: karRecord.record,
        statement: 'used',
        subject: Object.create(validSubject),
      }),
    (error) => error.code === 'ATTESTATION_INVALID' && error.path === 'subject'
  );
  assert.throws(
    () =>
      createCompositionAttestation(
        Object.assign(Object.create({ statement: 'used' }), {
          record: karRecord.record,
          subject: validSubject,
        })
      ),
    (error) => error.code === 'ATTESTATION_INVALID'
  );

  const nullProtoInput = Object.assign(Object.create(null), {
    record: karRecord.record,
    statement: 'used',
    subject: Object.assign(Object.create(null), validSubject),
  });
  const { attestation: usedAtt } = createCompositionAttestation(nullProtoInput);

  // 2. Valid KAR material reruns cleanly; missing material with requireUsage=true fails closed.
  const rerunOk = await verifyCompositionAttestation(usedAtt, {
    karMaterial: validMaterial,
    requireUsage: true,
  });
  assert.equal(rerunOk.ok, true);
  assert.equal(rerunOk.usage, 'rerun');

  const missingMat = await verifyCompositionAttestation(usedAtt, {
    requireUsage: true,
  });
  assert.deepEqual(missingMat, {
    ok: false,
    code: 'COMPOSITION_MEMBER_MISSING',
    path: 'subject',
  });

  // 3. Non-plain karMaterial (null, Object.create, array, Uint8Array) fails closed.
  for (const badMaterial of [
    null,
    Object.create(validMaterial),
    [],
    new Uint8Array(4),
  ]) {
    const verdict = await verifyCompositionAttestation(usedAtt, {
      karMaterial: badMaterial,
    });
    assert.deepEqual(verdict, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'subject',
    });
  }

  // 4. Non-boolean requireUsage and non-function verifySignature fail closed uniformly even on unsigned or content-only checks.
  for (const badReq of ['yes', null, 1]) {
    const withMaterial = await verifyCompositionAttestation(usedAtt, {
      karMaterial: validMaterial,
      requireUsage: badReq,
    });
    assert.deepEqual(withMaterial, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'requireUsage',
    });
    const withoutMaterial = await verifyCompositionAttestation(usedAtt, {
      requireUsage: badReq,
    });
    assert.deepEqual(withoutMaterial, {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'requireUsage',
    });
  }

  const pair = await generateEd25519Pair();
  const signedUsed = await signAttestation(usedAtt, pair.privateKey);
  assert.deepEqual(
    await verifyCompositionAttestation(usedAtt, { verifySignature: null }),
    { ok: false, code: 'ATTESTATION_INVALID', path: 'verifySignature' }
  );
  assert.deepEqual(
    await verifyCompositionAttestation(signedUsed, {
      checkSignature: false,
      verifySignature: null,
    }),
    { ok: false, code: 'ATTESTATION_INVALID', path: 'verifySignature' }
  );

  // 5. Prototype-inheriting karMaterial/requireUsage options are rejected cleanly without mutating globals.
  const protoUsageVerdict = await verifyCompositionAttestation(
    usedAtt,
    Object.create({ karMaterial: validMaterial, requireUsage: true })
  );
  assert.equal(protoUsageVerdict.ok, false);
  assert.equal(protoUsageVerdict.code, 'ATTESTATION_INVALID');
});
