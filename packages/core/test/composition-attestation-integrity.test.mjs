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
  createBoundedExcerpt,
  createCompositionAttestation,
  createCompositionRecord,
  evaluateComposedKar,
  karCompositionBinder,
  openComposedSession,
  queryComposedSession,
  verifyBoundedExcerpt,
  verifyCompositionAttestation,
  withCompositionSignature,
} from '../dist/composition/index.js';
import { cegNodeId, compileCegSource, parseCegSource } from '../dist/kar/authoring/index.js';

const encoder = new TextEncoder();

function makeImage(actor, text) {
  return createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode(text), meta: { source: `${actor}.txt` } }],
  });
}

async function generateEd25519Keypair() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { privateKey: pair.privateKey, publicKey };
}

async function makeSignedAttestation({
  principal = 'local',
  keyId = 'key-1',
  issuedAt = 100,
  expiresAt = 1000,
  keyringRoot,
  keypair,
} = {}) {
  const image = makeImage('attest-src', 'Verified composition attestation text.');
  const created = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: image.bytes }],
  });
  const cited = createCompositionAttestation({
    record: created.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: created.compositionRoot },
  });
  const kp = keypair ?? (await generateEd25519Keypair());
  const envelope = {
    format: 'composition-signature-1',
    version: 1,
    attestationRoot: cited.attestation.attestationRoot,
    algorithm: 'Ed25519',
    principal,
    keyId,
    ...(keyringRoot !== undefined ? { keyringRoot } : {}),
    issuedAt,
    expiresAt,
  };
  const payload = attestationSignaturePayload(envelope);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, payload));
  const signed = withCompositionSignature(cited.attestation, {
    principal,
    keyId,
    ...(keyringRoot !== undefined ? { keyringRoot } : {}),
    issuedAt,
    expiresAt,
    signature,
  });
  return { signed, cited: cited.attestation, payload, publicKey: kp.publicKey, privateKey: kp.privateKey };
}

test('verifyCompositionAttestation rejects malformed Ed25519 key lifecycle timestamps and negative now', async () => {
  const { signed, publicKey } = await makeSignedAttestation();
  const baseKey = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey,
  };
  const valid = await verifyCompositionAttestation(signed, {
    now: 200,
    keyring: { version: 1, sequence: 0, rotations: [], keys: [baseKey] },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.signature, 'verified');

  const malformedKeyCases = [
    ['notBefore -Infinity', { ...baseKey, notBefore: -Infinity }],
    ['notBefore null', { ...baseKey, notBefore: null }],
    ['notBefore negative', { ...baseKey, notBefore: -1 }],
    ['notBefore float', { ...baseKey, notBefore: 1.5 }],
    ['notBefore numeric string', { ...baseKey, notBefore: '10' }],
    ['notAfter Infinity', { ...baseKey, notAfter: Infinity }],
    ['notAfter numeric string', { ...baseKey, notAfter: '999999' }],
    ['notAfter float', { ...baseKey, notAfter: 500.5 }],
    ['revokedAt Infinity', { ...baseKey, revokedAt: Infinity }],
    ['revokedAt numeric string', { ...baseKey, revokedAt: '999999' }],
    ['revokedAt float', { ...baseKey, revokedAt: 500.5 }],
    ['inverted notBefore == notAfter', { ...baseKey, notBefore: 200, notAfter: 200 }],
    ['inverted notBefore > notAfter', { ...baseKey, notBefore: 300, notAfter: 250 }],
  ];
  for (const [label, key] of malformedKeyCases) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 200,
      keyring: { version: 1, sequence: 0, rotations: [], keys: [key] },
    });
    assert.equal(verdict.ok, false, `expected failure for ${label}`);
    assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH', `wrong code for ${label}`);
  }

  const stringKey = await verifyCompositionAttestation(signed, {
    now: 200,
    keyring: {
      version: 1,
      sequence: 0,
      rotations: [],
      keys: [{ ...baseKey, publicKey: 'a'.repeat(32) }],
    },
    verifySignature: () => true,
  });
  assert.equal(stringKey.ok, false);
  assert.equal(stringKey.code, 'ATTESTATION_KEY_MISMATCH');

  const negativeNow = await verifyCompositionAttestation(signed, {
    now: -1,
    publicKey,
  });
  assert.equal(negativeNow.ok, false);
  assert.equal(negativeNow.code, 'ATTESTATION_INVALID');
});

test('verifyCompositionAttestation fails closed on shadowed duplicate (principal, keyId) keyring entries', async () => {
  const { signed, publicKey } = await makeSignedAttestation();
  const other = await generateEd25519Keypair();
  const activeKey = {
    version: 1,
    principal: 'local',
    keyId: 'key-1',
    algorithm: 'Ed25519',
    publicKey,
  };
  const shadowedCases = [
    ['revoked sibling', { ...activeKey, publicKey: other.publicKey, revokedAt: 150 }],
    ['expired sibling', { ...activeKey, publicKey: other.publicKey, notAfter: 150 }],
    ['not-yet-valid sibling', { ...activeKey, publicKey: other.publicKey, notBefore: 500 }],
    ['malformed-length sibling', { ...activeKey, publicKey: new Uint8Array(16) }],
    ['non-Ed25519 sibling', { ...activeKey, algorithm: 'RSA', publicKey: other.publicKey }],
  ];
  for (const [label, sibling] of shadowedCases) {
    const verdict = await verifyCompositionAttestation(signed, {
      now: 200,
      keyring: { version: 1, sequence: 0, rotations: [], keys: [activeKey, sibling] },
    });
    assert.equal(verdict.ok, false, `expected shadowed duplicate rejection for ${label}`);
    assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH', `wrong code for ${label}`);
  }
});

test('verifyCompositionAttestation binds options.publicKey against options.keyring when both are supplied', async () => {
  const kpA = await generateEd25519Keypair();
  const kpB = await generateEd25519Keypair();

  const revokedKeyring = {
    version: 1,
    sequence: 0,
    rotations: [],
    keys: [
      {
        version: 1,
        principal: 'local',
        keyId: 'key-1',
        algorithm: 'Ed25519',
        publicKey: kpA.publicKey,
        revokedAt: 150,
      },
    ],
  };
  const revokedSigned = await makeSignedAttestation({
    keypair: kpA,
    keyringRoot: authorityKeyringRootV1(revokedKeyring),
  });
  const bypassedRevocation = await verifyCompositionAttestation(revokedSigned.signed, {
    now: 200,
    publicKey: kpA.publicKey,
    keyring: revokedKeyring,
  });
  assert.equal(bypassedRevocation.ok, false);
  assert.equal(bypassedRevocation.code, 'ATTESTATION_KEY_MISMATCH');

  const activeKeyring = {
    version: 1,
    sequence: 0,
    rotations: [],
    keys: [
      {
        version: 1,
        principal: 'local',
        keyId: 'key-1',
        algorithm: 'Ed25519',
        publicKey: kpA.publicKey,
      },
    ],
  };
  const rogueSigned = await makeSignedAttestation({
    keypair: kpB,
    keyringRoot: authorityKeyringRootV1(activeKeyring),
  });
  const mismatchedKey = await verifyCompositionAttestation(rogueSigned.signed, {
    now: 200,
    publicKey: kpB.publicKey,
    keyring: activeKeyring,
  });
  assert.equal(mismatchedKey.ok, false);
  assert.equal(mismatchedKey.code, 'ATTESTATION_KEY_MISMATCH');

  const nonUint8PublicKey = await verifyCompositionAttestation(revokedSigned.signed, {
    now: 200,
    publicKey: 'b'.repeat(32),
    verifySignature: () => true,
  });
  assert.equal(nonUint8PublicKey.ok, false);
  assert.equal(nonUint8PublicKey.code, 'ATTESTATION_KEY_MISMATCH');

  const validBoth = await makeSignedAttestation({
    keypair: kpA,
    keyringRoot: authorityKeyringRootV1(activeKeyring),
  });
  const consistent = await verifyCompositionAttestation(validBoth.signed, {
    now: 200,
    publicKey: kpA.publicKey,
    keyring: activeKeyring,
  });
  assert.equal(consistent.ok, true);
  assert.equal(consistent.signature, 'verified');
});

test('attestation signatures reject non-canonical base64, non-64-byte signatures, non-boolean verifier results, and empty keyringRoot', async () => {
  const { signed, cited, payload, publicKey } = await makeSignedAttestation();

  // Strip required RFC 4648 padding ('==') from a 64-byte signature.
  assert.equal(signed.signature.signature.endsWith('=='), true);
  const unpadded = structuredClone(signed);
  unpadded.signature.signature = signed.signature.signature.slice(0, -2);
  const unpaddedVerdict = await verifyCompositionAttestation(unpadded, {
    now: 200,
    publicKey,
  });
  assert.equal(unpaddedVerdict.ok, false);
  assert.equal(unpaddedVerdict.code, 'ATTESTATION_INVALID');

  // Set a non-zero unused low bit in the last base64 digit before '=='.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lastCharIndex = 85;
  const origVal = alphabet.indexOf(signed.signature.signature[lastCharIndex]);
  assert.equal(origVal & 0x0f, 0);
  const malleable = structuredClone(signed);
  malleable.signature.signature =
    signed.signature.signature.slice(0, lastCharIndex) +
    alphabet[origVal | 0x01] +
    signed.signature.signature.slice(lastCharIndex + 1);
  const malleableVerdict = await verifyCompositionAttestation(malleable, {
    now: 200,
    publicKey,
  });
  assert.equal(malleableVerdict.ok, false);
  assert.equal(malleableVerdict.code, 'ATTESTATION_INVALID');

  // Non-64-byte signature must fail even when a custom verifySignature callback returns true.
  const shortBytes = new Uint8Array(16).fill(7);
  const shortAtt = structuredClone(signed);
  shortAtt.signature.signature = Buffer.from(shortBytes).toString('base64');
  shortAtt.signature.signatureRoot = digestDomain(
    'composition-attestation-signature',
    canonicalCbor({ payload, signature: shortBytes }),
  );
  const shortVerdict = await verifyCompositionAttestation(shortAtt, {
    now: 200,
    publicKey,
    verifySignature: () => true,
  });
  assert.equal(shortVerdict.ok, false);
  assert.equal(shortVerdict.code, 'ATTESTATION_INVALID');

  // Truthy non-boolean return from custom verifySignature must fail closed.
  const truthyVerdict = await verifyCompositionAttestation(signed, {
    now: 200,
    publicKey,
    verifySignature: () => 'verified',
  });
  assert.equal(truthyVerdict.ok, false);
  assert.equal(truthyVerdict.code, 'ATTESTATION_SIGNATURE_INVALID');

  // Empty keyringRoot passed to withCompositionSignature must throw rather than silently drop.
  assert.throws(
    () =>
      withCompositionSignature(cited, {
        principal: 'local',
        keyId: 'key-1',
        keyringRoot: '',
        issuedAt: 100,
        expiresAt: 1000,
        signature: new Uint8Array(64),
      }),
    (error) => error.code === 'ATTESTATION_INVALID',
  );
});

test('verifyBoundedExcerpt remounts options.image from bytes and rejects forged images or conflicting inputs', () => {
  const alpha = makeImage('excerpt-alpha', 'Alpha verified excerpt text.');
  const beta = makeImage('excerpt-beta', 'Beta completely different image.');
  const created = createBoundedExcerpt({ image: alpha.bytes, objectIds: [alpha.objects[0].id] });

  // Forged object carrying alpha's roots/objects but beta's raw bytes.
  const forgedWithWrongBytes = {
    ...beta,
    stateRoot: alpha.stateRoot,
    commitDigest: alpha.commitDigest,
    commit: { ...beta.commit, objectRoot: alpha.commit.objectRoot },
    objects: alpha.objects,
  };
  const wrongBytesVerdict = verifyBoundedExcerpt(created.excerpt, { image: forgedWithWrongBytes });
  assert.equal(wrongBytesVerdict.ok, false);

  // Forged object with no bytes at all.
  const forgedNoBytes = {
    stateRoot: alpha.stateRoot,
    commitDigest: alpha.commitDigest,
    commit: { objectRoot: alpha.commit.objectRoot },
    objects: alpha.objects,
  };
  const noBytesVerdict = verifyBoundedExcerpt(created.excerpt, { image: forgedNoBytes });
  assert.equal(noBytesVerdict.ok, false);
  assert.equal(noBytesVerdict.code, 'EXCERPT_INVALID');

  // Forged object with corrupted bytes.
  const corruptedBytes = Uint8Array.from(alpha.bytes);
  corruptedBytes[corruptedBytes.length - 1] ^= 0x01;
  const corruptedVerdict = verifyBoundedExcerpt(created.excerpt, {
    image: { ...alpha, bytes: corruptedBytes },
  });
  assert.equal(corruptedVerdict.ok, false);
  assert.equal(corruptedVerdict.code, 'EXCERPT_INVALID');

  // Valid bytes paired with tampered wrapper metadata must also be rejected.
  const tamperedMetadata = { ...alpha, stateRoot: beta.stateRoot };
  const metadataVerdict = verifyBoundedExcerpt(created.excerpt, { image: tamperedMetadata });
  assert.equal(metadataVerdict.ok, false);
  assert.equal(metadataVerdict.code, 'EXCERPT_INCLUSION_MISMATCH');

  // Supplying conflicting options.image and options.imageBytes must fail closed.
  const conflictVerdict = verifyBoundedExcerpt(created.excerpt, {
    image: alpha,
    imageBytes: beta.bytes,
  });
  assert.equal(conflictVerdict.ok, false);
  assert.equal(conflictVerdict.code, 'EXCERPT_INCLUSION_MISMATCH');

  // Valid mounted image and consistent image + imageBytes continue to verify.
  assert.equal(verifyBoundedExcerpt(created.excerpt, { image: alpha }).ok, true);
  assert.equal(
    verifyBoundedExcerpt(created.excerpt, { image: alpha, imageBytes: alpha.bytes }).ok,
    true,
  );
});

test('openComposedSession isolates verified host and member buffers from post-open mutation', () => {
  const good = makeImage('session-good', 'Verified alpha sentence for session query.');
  const evil = makeImage('session-evil', 'Tampered beta sentence injected after open.');
  const created = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: good.bytes }],
  });

  const mutableMemberBytes = Uint8Array.from(good.bytes);
  const mutableMembers = { doc: { bytes: mutableMemberBytes } };
  const session = openComposedSession(created.record, { members: mutableMembers });

  // Mutate both the caller's Uint8Array in place, the members map entry, and the returned session view after open.
  mutableMemberBytes.fill(0);
  mutableMembers.doc = { bytes: evil.bytes };
  session.material.doc.bytes.fill(0);
  session.material.doc = { bytes: evil.bytes };

  const verifiedQuery = queryComposedSession(session, {
    eql: 'FROM chunk SEARCH "verified" LIMIT 5',
  });
  assert.equal(verifiedQuery.results[0].status, 'queried');
  assert.equal(verifiedQuery.results[0].hits.length, 1);
  assert.equal(verifiedQuery.results[0].hits[0].objectId, good.objects[0].id);

  const tamperedQuery = queryComposedSession(session, {
    eql: 'FROM chunk SEARCH "tampered" LIMIT 5',
  });
  assert.equal(tamperedQuery.results[0].hits.length, 0);

  // Also verify hostBytes and KAR sidecar bytes are isolated from post-open mutation.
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
  const hostImg = createKnowledgeImageV5({
    actor: 'session-kar-host',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The operator must close the valve for safety.'),
        meta: { source: 'step.txt' },
      },
    ],
  });
  const parsed = parseCegSource(sourceText);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: hostImg.bytes });
  assert.equal(compiled.ok, true);
  const sidecarBytes = encoder.encode(JSON.stringify(compiled.sidecar));
  const bound = karCompositionBinder(hostImg.bytes, sidecarBytes);
  const karRec = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: hostImg.bytes, knowledgeRoot: bound.knowledgeRoot },
    members: [{ alias: 'graph', kind: 'kar-sidecar', bytes: sidecarBytes, bindsTo: 'host' }],
    karBinder: karCompositionBinder,
  });

  const mutableHost = Uint8Array.from(hostImg.bytes);
  const mutableSidecar = Uint8Array.from(sidecarBytes);
  const karSession = openComposedSession(karRec.record, {
    hostBytes: mutableHost,
    members: { graph: { bytes: mutableSidecar } },
    karBinder: karCompositionBinder,
  });
  mutableHost.fill(0);
  mutableSidecar.fill(0);
  karSession.hostBytes.fill(0);
  karSession.material.graph.bytes.fill(0);

  const karPlan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: cegNodeId('procedure'), queryTerm: 'valve' }] },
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
  const evaluated = evaluateComposedKar(karSession, {
    alias: 'graph',
    proposition: 'Is the valve closed?',
    plan: karPlan,
  });
  assert.equal(evaluated.evaluation.status, 'SATISFIED');
});
