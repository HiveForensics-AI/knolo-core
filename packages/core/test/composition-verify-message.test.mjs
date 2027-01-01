import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CompositionError,
  createBoundedExcerpt,
  createCompositionAttestation,
  createCompositionRecord,
  openComposedSession,
  verifyBoundedExcerpt,
  verifyCompositionAttestation,
  verifyCompositionRecord,
  withCompositionSignature,
} from '../dist/composition/index.js';
import { createKnowledgeImageV5 } from '../dist/index.js';

const image = (text) =>
  createKnowledgeImageV5({
    actor: 'message-test',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });
const law = image('Law text.');
const notes = image('Notes text.');
const { record } = createCompositionRecord({
  availability: 'digest',
  members: [
    { alias: 'law', kind: 'v5-image', bytes: law.bytes },
    { alias: 'notes', kind: 'v5-image', bytes: notes.bytes },
  ],
});

test('verifyCompositionRecord says which member is wrong and why', () => {
  const missing = verifyCompositionRecord(record, {
    requireMaterial: true,
    members: { law: { bytes: law.bytes } },
  });
  assert.deepEqual(missing, {
    ok: false,
    code: 'COMPOSITION_MEMBER_MISSING',
    path: 'notes',
    message: 'Missing material for notes.',
  });
  const changed = { ...record, compositionRoot: law.stateRoot };
  assert.deepEqual(verifyCompositionRecord(changed), {
    ok: false,
    code: 'COMPOSITION_ROOT_MISMATCH',
    path: 'compositionRoot',
    message: 'compositionRoot does not match the record.',
  });
  const material = createCompositionRecord({
    members: [{ alias: 'law', kind: 'v5-image', bytes: law.bytes }],
  }).record;
  assert.throws(() => openComposedSession(material, { members: {} }), {
    code: 'COMPOSITION_MEMBER_MISSING',
    path: 'law',
    message:
      'Composition did not verify: COMPOSITION_MEMBER_MISSING. Missing material for law.',
  });
});

test('verifyBoundedExcerpt says why an excerpt is refused', () => {
  const { excerpt } = createBoundedExcerpt({
    image: law.bytes,
    objectIds: [law.objects[0].id],
  });
  const refusals = [
    [{}, 'EXCERPT_PARENT_MISSING', 'needs its parent image'],
    [
      { imageBytes: notes.bytes },
      'EXCERPT_INCLUSION_MISMATCH',
      'is not the parent of this excerpt',
    ],
    [
      { image: law, imageBytes: notes.bytes },
      'EXCERPT_INCLUSION_MISMATCH',
      'two different images',
    ],
    [[], 'EXCERPT_INVALID', 'options must be an object'],
  ];
  for (const [options, code, message] of refusals) {
    const verdict = verifyBoundedExcerpt(excerpt, options);
    assert.equal(verdict.code, code);
    assert.ok(verdict.message.includes(message), verdict.message);
  }
  assert.equal(
    verifyBoundedExcerpt(excerpt, { imageBytes: law.bytes }).ok,
    true
  );
});

test('verifyCompositionAttestation tells three key problems apart', async () => {
  const { attestation } = createCompositionAttestation({
    record,
    subject: { kind: 'composition', compositionRoot: record.compositionRoot },
    statement: 'mount',
  });
  const fields = { principal: 'me', keyId: 'k1', issuedAt: 1, expiresAt: 100 };
  const signed = withCompositionSignature(attestation, {
    ...fields,
    signature: new Uint8Array(64),
  });
  const keyring = (key) => ({
    version: 1,
    sequence: 0,
    rotations: [],
    keys: [
      {
        version: 1,
        principal: 'me',
        keyId: 'k1',
        algorithm: 'Ed25519',
        publicKey: new Uint8Array(32),
        ...key,
      },
    ],
  });
  const check = (options) =>
    verifyCompositionAttestation(signed, { now: 50, ...options });

  for (const [options, message] of [
    [{}, 'Signature verification needs a public key or keyring.'],
    [
      { keyring: keyring({ notAfter: 40 }) },
      'Keyring key is outside its validity window.',
    ],
    [
      { keyring: keyring({ keyId: 'k2' }) },
      'Keyring does not contain exactly one matching Ed25519 key.',
    ],
  ]) {
    const verdict = await check(options);
    assert.equal(verdict.code, 'ATTESTATION_KEY_MISMATCH');
    assert.equal(verdict.message, message);
  }

  const publicKey = new Uint8Array(32);
  const failing = (error) =>
    check({
      publicKey,
      verifySignature() {
        throw error;
      },
    });
  const unreadable = Object.defineProperty(new Error(), 'message', {
    get() {
      throw new Error('no message');
    },
  });
  const unknown = 'The check stopped with an unknown error.';
  for (const [error, message] of [
    [new Error('Key service is offline.'), 'Key service is offline.'],
    [new Error('a\0b\x9b31m'), 'a\\u0000b\\u009b31m'],
    [new Error('two\n  lines '), 'two lines'],
    [new Error('x'.repeat(600)), `${'x'.repeat(497)}...`],
    [unreadable, unknown],
    [new Error(''), unknown],
    ['text', unknown],
    [undefined, unknown],
  ]) {
    assert.deepEqual(await failing(error), {
      ok: false,
      code: 'ATTESTATION_INVALID',
      message,
    });
  }
  const own = new CompositionError('ATTESTATION_EXPIRED', 'Too old.', 'x');
  assert.deepEqual(await failing(own), {
    ok: false,
    code: 'ATTESTATION_EXPIRED',
    path: 'x',
    message: 'Too old.',
  });
});
