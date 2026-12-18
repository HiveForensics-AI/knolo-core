import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import {
  assertCompositionRoot,
  createBoundedExcerpt,
  createCompositionAttestation,
  createCompositionRecord,
  karCompositionBinder,
  openComposedSession,
  queryComposedSession,
  verifyCompositionAttestation,
  verifyCompositionRecord,
  withCompositionSignature,
} from '../dist/composition/index.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const schemaDir = path.join(repo, 'schemas/experimental/composition');

test('composition schemas are closed and name their formats', () => {
  const names = readdirSync(schemaDir).filter((name) => name.endsWith('.schema.json')).sort();
  assert.deepEqual(names, [
    'composition-attestation-v1.schema.json',
    'composition-bundle-v1.schema.json',
    'composition-commerce-v1.schema.json',
    'composition-excerpt-v1.schema.json',
    'composition-record-v1.schema.json',
    'composition-signature-v1.schema.json',
  ]);
  for (const name of names) {
    const schema = JSON.parse(readFileSync(path.join(schemaDir, name), 'utf8'));
    assert.equal(schema.additionalProperties, false, name);
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.match(schema.properties.format.const, /^composition-/);
  }
  const root = readFileSync(path.join(repo, 'packages/core/src/index.ts'), 'utf8');
  assert.equal(root.includes('createCompositionRecord'), false);
  assert.equal(root.includes('composition-record-1'), false);
});

test('composed query keeps each member plan and can require image policy', async () => {
  const policy = { version: 1, default: 'allow' };
  const image = createKnowledgeImageV5({
    actor: 'composition-query',
    sequence: 1,
    policy,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('billing demo sentence'), meta: { source: 'billing.txt' } }],
  });
  const pack = await buildPack([{ id: 'notes', text: 'billing appears in the pack' }]);
  const created = createCompositionRecord({
    availability: 'material',
    members: [
      { alias: 'pack', kind: 'v4-pack', bytes: pack },
      { alias: 'image', kind: 'v5-image', bytes: image.bytes },
    ],
  });
  const session = openComposedSession(created.record, {
    members: { image: { bytes: image.bytes }, pack: { bytes: pack } },
  });
  const result = queryComposedSession(session, { eql: 'FROM chunk SEARCH "billing" LIMIT 5', question: 'billing' });
  assert.deepEqual(result.results.map((row) => row.alias), ['image', 'pack']);
  assert.equal(result.results[0].status, 'queried');
  assert.equal(result.results[1].status, 'queried');
  assert.equal(typeof result.results[0].planRoot, 'string');
  assert.equal(result.results[1].planRoot, undefined);
  const direct = result.results[0].planRoot;
  const again = queryComposedSession(session, { eql: 'FROM chunk SEARCH "billing" LIMIT 5' });
  assert.equal(again.results[0].planRoot, direct);
  const authorized = queryComposedSession(session, {
    eql: 'FROM chunk SEARCH "billing" LIMIT 5',
    requirePolicy: true,
    policy,
    principal: 'local',
  });
  assert.equal(typeof authorized.results[0].authorizationRoot, 'string');
  assert.throws(
    () => queryComposedSession(session, { eql: 'FROM chunk SEARCH "billing" LIMIT 5', requirePolicy: true, principal: 'local' }),
    (error) => error.code === 'COMPOSITION_POLICY_INVALID',
  );
});

test('attestation rejects a stale composition root, an inactive key, and a nested host without its own bytes', async () => {
  const encoder = new TextEncoder();
  const image = createKnowledgeImageV5({
    actor: 'composition-root',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('root check'), meta: { source: 'root.txt' } }],
  });
  const other = createKnowledgeImageV5({
    actor: 'composition-other',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('other image'), meta: { source: 'other.txt' } }],
  });
  const created = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: image.bytes }],
  });
  const stale = { ...created.record, availability: 'digest' };
  assert.throws(
    () => createCompositionAttestation({ record: stale, statement: 'cited', subject: { kind: 'composition', compositionRoot: stale.compositionRoot } }),
    (error) => error.code === 'COMPOSITION_ROOT_MISMATCH',
  );
  assert.equal(assertCompositionRoot(created.record).compositionRoot, created.compositionRoot);
  const cited = createCompositionAttestation({
    record: created.record,
    statement: 'cited',
    subject: { kind: 'composition', compositionRoot: created.compositionRoot },
  });
  const signed = withCompositionSignature(cited.attestation, {
    principal: 'local',
    keyId: 'key-1',
    issuedAt: 10,
    expiresAt: 50,
    signature: new Uint8Array(64),
  });
  const publicKey = new Uint8Array(32);
  const revoked = await verifyCompositionAttestation(signed, {
    now: 20,
    keyring: { version: 1, sequence: 0, rotations: [], keys: [{ version: 1, principal: 'local', keyId: 'key-1', algorithm: 'Ed25519', publicKey, revokedAt: 15 }] },
    verifySignature: () => true,
  });
  assert.equal(revoked.ok, false);
  assert.equal(revoked.code, 'ATTESTATION_KEY_MISMATCH');
  const active = await verifyCompositionAttestation(signed, {
    now: 20,
    keyring: { version: 1, sequence: 0, rotations: [], keys: [{ version: 1, principal: 'local', keyId: 'key-1', algorithm: 'Ed25519', publicKey }] },
    verifySignature: () => true,
  });
  assert.equal(active.ok, true);
  assert.equal(active.signature, 'verified');
  const child = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: image.bytes },
    members: [{ alias: 'note', kind: 'v5-image', bytes: other.bytes }],
  });
  const parent = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'inner', kind: 'composition', record: child.record }],
  });
  const missingHost = verifyCompositionRecord(parent.record, {
    members: { inner: { record: child.record, members: { note: { bytes: other.bytes } } } },
  });
  assert.equal(missingHost.ok, false);
  assert.equal(missingHost.code, 'COMPOSITION_MEMBER_MISSING');
  assert.equal(missingHost.path, 'host');
  const nested = verifyCompositionRecord(parent.record, {
    members: { inner: { record: child.record, hostBytes: image.bytes, members: { note: { bytes: other.bytes } } } },
  });
  assert.equal(nested.ok, true);
});

test('strict verification accepts nested material by composition root or alias', () => {
  const image = (text) => createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} }],
  }).bytes;
  const hostBytes = image('child host');
  const bytes = image('child note');
  const child = createCompositionRecord({
    host: { kind: 'v5-image', bytes: hostBytes },
    members: [{ alias: 'note', kind: 'v5-image', bytes }],
  });
  const material = { record: child.record, hostBytes, members: { note: { bytes } } };
  const nested = { [child.compositionRoot]: material };
  for (const availability of ['digest', 'material']) {
    const { record } = createCompositionRecord({
      availability,
      members: [{ alias: 'inner', kind: 'composition', record: child.record }],
    });
    const requireMaterial = availability === 'digest';
    const byAlias = verifyCompositionRecord(record, { requireMaterial, members: { inner: material } });
    assert.equal(byAlias.ok, true);
    assert.deepEqual(verifyCompositionRecord(record, { requireMaterial, nested }), byAlias);
    for (const [path, missing] of [['host', { hostBytes: undefined }], ['note', { members: {} }]]) {
      const result = verifyCompositionRecord(record, {
        requireMaterial,
        nested: { [child.compositionRoot]: { ...material, ...missing } },
      });
      assert.deepEqual(result, { ok: false, code: 'COMPOSITION_MEMBER_MISSING', path });
    }
  }
});

test('composition conformance stays locked', () => {
  const result = spawnSync(process.execPath, [path.join(repo, 'conformance/composition/v1/run.mjs')], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /composition-conformance-v1 16/);
});

test('composition verification rejects mismatched excerpt bindings and forged v4 packs', async () => {
  const encoder = new TextEncoder();
  const imgA = createKnowledgeImageV5({
    actor: 'excerpt-parent-a',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha evidence'), meta: { source: 'a.txt' } }],
  });
  const imgB = createKnowledgeImageV5({
    actor: 'excerpt-parent-b',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('beta evidence'), meta: { source: 'b.txt' } }],
  });
  const excerptB = createBoundedExcerpt({
    image: imgB.bytes,
    objectIds: [imgB.objects[0].id],
  });
  const digestBoundB = { ...excerptB.excerpt, inclusion: 'digest-bound' };
  const record = createCompositionRecord({
    availability: 'material',
    members: [
      {
        alias: 'ex',
        kind: 'excerpt',
        excerptRoot: excerptB.excerptRoot,
        parentStateRoot: imgA.stateRoot,
        parentObjectRoot: imgA.commit.objectRoot,
        parentCommitDigest: imgA.commitDigest,
        inclusion: 'included',
      },
    ],
  }).record;

  // Supplying a digest-bound excerpt from imgB against a record claiming an included excerpt from imgA must fail closed.
  const wrongParent = verifyCompositionRecord(record, {
    requireMaterial: true,
    members: { ex: { excerpt: digestBoundB } },
  });
  assert.equal(wrongParent.ok, false);
  assert.equal(wrongParent.code, 'EXCERPT_INCLUSION_MISMATCH');

  // Matching parent bindings with inclusion='included' still fails closed when parentBytes is omitted.
  const recordB = createCompositionRecord({
    availability: 'material',
    members: [
      {
        alias: 'ex',
        kind: 'excerpt',
        excerptRoot: excerptB.excerptRoot,
        parentStateRoot: imgB.stateRoot,
        parentObjectRoot: imgB.commit.objectRoot,
        parentCommitDigest: imgB.commitDigest,
        inclusion: 'included',
      },
    ],
  }).record;
  const missingParent = verifyCompositionRecord(recordB, {
    requireMaterial: true,
    members: { ex: { excerpt: excerptB.excerpt } },
  });
  assert.equal(missingParent.ok, false);
  assert.equal(missingParent.code, 'EXCERPT_PARENT_MISSING');

  const validExcerpt = verifyCompositionRecord(recordB, {
    requireMaterial: true,
    members: { ex: { excerpt: excerptB.excerpt, parentBytes: imgB.bytes } },
  });
  assert.equal(validExcerpt.ok, true);

  // Forged V4 pack with arbitrary unverified digests in header must be rejected by createCompositionRecord and verifyCompositionRecord.
  const manifestBytes = encoder.encode('{}');
  const dirBytes = encoder.encode('[]');
  const headerLen = 192 + manifestBytes.length + dirBytes.length;
  const forged = new Uint8Array(headerLen + 16);
  forged.set(encoder.encode('KNLOV4\0\0'), 0);
  const dv = new DataView(forged.buffer);
  dv.setUint16(8, 4, true);
  dv.setUint16(10, 0, true);
  dv.setUint32(12, headerLen, true);
  dv.setUint32(16, 0, true);
  dv.setUint32(20, manifestBytes.length, true);
  dv.setUint32(24, dirBytes.length, true);
  forged.set(encoder.encode(`sha256-${'a'.repeat(64)}`), 32);
  forged.set(encoder.encode(`sha256-${'b'.repeat(64)}`), 112);
  forged.set(manifestBytes, 192);
  forged.set(dirBytes, 192 + manifestBytes.length);

  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'forged', kind: 'v4-pack', bytes: forged }],
      }),
    (error) => error.code === 'COMPOSITION_DIGEST_MISMATCH',
  );

  // Corrupted body bytes in a real V4 pack must also fail closed during verifyCompositionRecord.
  const validPack = await buildPack([{ id: 'doc-1', text: 'verified v4 pack body' }]);
  const packRecord = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'p', kind: 'v4-pack', bytes: validPack }],
  }).record;
  const corruptedPack = new Uint8Array(validPack);
  corruptedPack[corruptedPack.length - 1] ^= 0xff;
  const badV4 = verifyCompositionRecord(packRecord, {
    requireMaterial: true,
    members: { p: { bytes: corruptedPack } },
  });
  assert.equal(badV4.ok, false);
  assert.equal(badV4.code, 'COMPOSITION_DIGEST_MISMATCH');
});

test('karCompositionBinder rejects invalid UTF-8 KAR sidecar bytes and composed session queries require own material entries', () => {
  const encoder = new TextEncoder();
  const img = createKnowledgeImageV5({
    actor: 'kar-utf8-test',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('evidence'), meta: { source: 'a.txt' } }],
  });

  // Valid JSON structure containing an invalid UTF-8 byte (0xff) inside a string must fail closed.
  const badGraphBytes = Uint8Array.from([
    ...encoder.encode('{"note":"'),
    0xff,
    ...encoder.encode('"}'),
  ]);
  assert.throws(
    () => karCompositionBinder(img.bytes, badGraphBytes),
    (error) => error.code === 'COMPOSITION_KAR_UNBOUND',
  );

  // Composed session query must ignore prototype-inherited material keys like constructor/toString.
  const composed = createCompositionRecord({
    availability: 'digest',
    members: [{ alias: 'toString', kind: 'v5-image', bytes: img.bytes }],
  }).record;
  const session = openComposedSession(composed);
  const queried = queryComposedSession(session, { eql: 'FROM chunk LIMIT 1' });
  assert.equal(queried.results[0].alias, 'toString');
  assert.equal(queried.results[0].status, 'not-queryable');
});
