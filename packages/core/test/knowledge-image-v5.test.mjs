import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  buildPack,
  canonicalCbor,
  createKnowledgeImageV5,
  decodeCbor,
  decodeCanonicalCbor,
  V5_MAX_CBOR_DEPTH,
  digestBytes,
  digestDomain,
  inspectKnowledgeImageV5,
  migrateV4ToV5,
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
} from '../dist/index.js';

function hex(bytes) {
  return Buffer.from(bytes).toString('hex');
}

function sharedFixture() {
  return Uint8Array.from(Buffer.from(readFileSync('../../conformance/v5/knowledge-image-v5.fixture.base64', 'utf8').trim(), 'base64'));
}

function legacyMigrationFixture() {
  return Uint8Array.from(Buffer.from(readFileSync('../../conformance/packs/legacy-v3-migration.fixture.base64', 'utf8').trim(), 'base64'));
}

test('shared V5 binary fixture verifies against the published roots', () => {
  const result = verifyKnowledgeImageV5(sharedFixture());
  assert.equal(result.stateRoot, 'sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694');
  assert.equal(result.commitDigest, 'sha256-7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177');
  assert.equal(result.segments.length, 3);
});

test('legacy migration matches the shared cross-runtime V5 image', async () => {
  const migration = await migrateV4ToV5(legacyMigrationFixture());
  const expected = Uint8Array.from(Buffer.from(readFileSync('../../conformance/v5/migrated-legacy-v3.fixture.base64', 'utf8').trim(), 'base64'));
  assert.deepEqual([...migration.image], [...expected]);
  assert.equal(migration.receipt.stateRoot, 'sha256-e49edad45514b6ca08f2d350a094ff7750bfc7b833ac8b2ed17ddf7cafd3037c');
});

test('V4 claims and agents migrate as traceable JSON objects', async () => {
  const source = Uint8Array.from(Buffer.from(readFileSync('../../conformance/packs/v4-claims-agents-migration.fixture.base64', 'utf8').trim(), 'base64'));
  const migration = await migrateV4ToV5(source);
  const image = mountKnowledgeImageV5(migration.image);
  assert.deepEqual(image.objects.map((object) => object.kind).sort(), ['agents', 'chunk', 'chunk', 'claims', 'metadata', 'source', 'source']);
  assert.equal(migration.receipt.stateRoot, 'sha256-fbd098cf220b414a1dea60fe237da2bfbe4728831db6bd6f43b3c8125987d059');
});

// Rebuilds an image with the object/event segment payloads replaced and the
// whole digest chain (roots, segment digests, commit, superblock) recomputed,
// so only the segment content under test differs from a valid image.
function rebuildImage(image, { objects, events }) {
  const mounted = mountKnowledgeImageV5(image.bytes);
  const payloadOf = (kind) => {
    const segment = mounted.segments.find((entry) => entry.kind === kind);
    return image.bytes.slice(segment.offset + 48, segment.offset + segment.length);
  };
  const objectPayload = objects ? canonicalCbor(objects) : payloadOf(1);
  const eventPayload = events ? canonicalCbor(events) : payloadOf(2);
  const commit = {
    ...mounted.commit,
    objectRoot: digestDomain(
      'object-root',
      canonicalCbor((objects ?? mounted.objects).map((object) => object.id))
    ),
    eventRoot: digestDomain(
      'event-root',
      canonicalCbor((events ?? mounted.events).map((event) => event.id))
    ),
    objectSegmentDigest: digestDomain('segment', objectPayload),
    eventSegmentDigest: digestDomain('segment', eventPayload),
  };
  const commitPayload = canonicalCbor(commit);
  const segment = (kind, payload) => {
    const out = new Uint8Array(48 + payload.length);
    const view = new DataView(out.buffer);
    out.set(new TextEncoder().encode('KSEG'), 0);
    view.setUint8(4, kind);
    view.setUint8(5, 1);
    view.setBigUint64(8, BigInt(payload.length), true);
    out.set(digestBytes(digestDomain('segment', payload)), 16);
    out.set(payload, 48);
    return out;
  };
  const body = [segment(1, objectPayload), segment(2, eventPayload)];
  const commitSegment = segment(3, commitPayload);
  const commitOffset = 272 + body[0].length + body[1].length;
  const commitDigest = digestDomain('commit', commitPayload);
  const stateRoot = digestDomain('state', digestBytes(commitDigest));
  const superblock = new Uint8Array(128);
  const superblockView = new DataView(superblock.buffer);
  superblock.set(new TextEncoder().encode('KNLOSB1\0'), 0);
  superblockView.setBigUint64(8, 1n, true);
  superblockView.setBigUint64(16, BigInt(commitOffset), true);
  superblockView.setBigUint64(24, BigInt(commitSegment.length), true);
  superblock.set(digestBytes(commitDigest), 32);
  superblock.set(digestBytes(stateRoot), 64);
  superblock.set(digestBytes(digestDomain('superblock', superblock.slice(0, 96))), 96);
  const out = new Uint8Array(commitOffset + commitSegment.length);
  out.set(image.bytes.slice(0, 16), 0);
  out.set(superblock, 16);
  out.set(body[0], 272);
  out.set(body[1], 272 + body[0].length);
  out.set(commitSegment, commitOffset);
  return out;
}

test('V5 verifier rejects object and event segments that are not sorted by id', () => {
  const image = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [0, 1, 2, 3].map((index) => ({
      kind: 'metadata',
      bytes: new TextEncoder().encode(`object-${index}`),
      meta: { index },
    })),
  });
  const mounted = mountKnowledgeImageV5(image.bytes);
  assert.ok(mounted.objects.length > 1 && mounted.events.length > 1);
  // KIP-0002: the object segment is sorted by object ID and the event
  // segment by event ID. Reversed or duplicated entries keep a valid digest
  // chain here, so only the canonical order can reject them.
  const reversedObjects = [...mounted.objects].reverse();
  assert.throws(
    () => mountKnowledgeImageV5(rebuildImage(image, { objects: reversedObjects })),
    /object segment is not sorted/
  );
  const duplicatedObjects = [mounted.objects[0], ...mounted.objects];
  assert.throws(
    () => mountKnowledgeImageV5(rebuildImage(image, { objects: duplicatedObjects })),
    /object segment is not sorted/
  );
  const reversedEvents = [...mounted.events].reverse();
  assert.throws(
    () => mountKnowledgeImageV5(rebuildImage(image, { events: reversedEvents })),
    /event segment is not sorted/
  );
  const duplicatedEvents = [mounted.events[0], ...mounted.events];
  assert.throws(
    () => mountKnowledgeImageV5(rebuildImage(image, { events: duplicatedEvents })),
    /event segment is not sorted/
  );
  // The untouched image still verifies.
  assert.equal(verifyKnowledgeImageV5(image.bytes).stateRoot, image.stateRoot);
});

test('V5 canonical CBOR and state roots are deterministic', () => {
  const value = canonicalCbor({ b: 'x', a: 1 });
  assert.equal(hex(value), 'a261610161626178');

  const first = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }],
  });
  const second = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }],
  });
  assert.deepEqual([...first.bytes], [...second.bytes]);
  assert.equal(first.stateRoot, 'sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694');
  assert.equal(first.commitDigest, 'sha256-7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177');
  assert.deepEqual(verifyKnowledgeImageV5(first.bytes), inspectKnowledgeImageV5(first.bytes));
  assert.equal(mountKnowledgeImageV5(first.bytes).objects.length, 1);
  assert.equal(digestDomain('test', new TextEncoder().encode('x')), 'sha256-f2ef6e7155fb1d7440d3119fbbb0d9956b62e857332323ccaa1986763d079147');
});

test('V5 verifier fails closed on truncation, digest tampering, and missing superblocks', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }] });
  assert.throws(() => verifyKnowledgeImageV5(image.bytes.slice(0, -1)), /truncated|segment|superblock/i);

  const tampered = image.bytes.slice();
  tampered[400] ^= 0x01;
  assert.throws(() => verifyKnowledgeImageV5(tampered), /digest|root|CBOR/i);

  const noSuperblock = image.bytes.slice();
  noSuperblock.fill(0, 16, 16 + 128 * 2);
  assert.throws(() => verifyKnowledgeImageV5(noSuperblock), /superblock/i);
});

test('V5 verifier rejects malformed digest-typed commit fields', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }] });
  const malformed = image.bytes.slice();
  const commitSegment = inspectKnowledgeImageV5(malformed).segments.find((segment) => segment.kind === 3);
  const payloadOffset = commitSegment.offset + 48;
  const payloadEnd = commitSegment.offset + commitSegment.length;
  const commit = decodeCanonicalCbor(malformed.slice(payloadOffset, payloadEnd));
  commit.objectRoot = `sha256-${'g'.repeat(64)}`;
  const payload = canonicalCbor(commit);
  assert.equal(payload.length, payloadEnd - payloadOffset);
  malformed.set(payload, payloadOffset);
  malformed.set(Buffer.from(digestDomain('segment', payload).slice(7), 'hex'), commitSegment.offset + 16);
  const commitDigest = digestDomain('commit', payload);
  const stateRoot = digestDomain('state', Buffer.from(commitDigest.slice(7), 'hex'));
  for (const superblockOffset of [16, 144]) {
    const superblock = malformed.slice(superblockOffset, superblockOffset + 128);
    superblock.set(Buffer.from(commitDigest.slice(7), 'hex'), 32);
    superblock.set(Buffer.from(stateRoot.slice(7), 'hex'), 64);
    superblock.set(Buffer.from(digestDomain('superblock', superblock.slice(0, 96)).slice(7), 'hex'), 96);
    malformed.set(superblock, superblockOffset);
  }
  assert.throws(() => verifyKnowledgeImageV5(malformed), /digest|commit/i);
});

test('V5 verifier accepts unknown optional segments without changing the state root', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }] });
  const payload = new TextEncoder().encode('future');
  const optional = new Uint8Array(48 + payload.length);
  optional.set(new TextEncoder().encode('KSEG'), 0);
  const optionalView = new DataView(optional.buffer);
  optionalView.setUint8(4, 128);
  optionalView.setUint8(5, 1);
  optionalView.setBigUint64(8, BigInt(payload.length), true);
  optional.set(Buffer.from(digestDomain('segment', payload).slice(7), 'hex'), 16);
  optional.set(payload, 48);
  const extended = new Uint8Array(image.bytes.length + optional.length);
  extended.set(image.bytes);
  extended.set(optional, image.bytes.length);
  const result = verifyKnowledgeImageV5(extended);
  assert.equal(result.stateRoot, image.stateRoot);
  assert.equal(result.segments.at(-1)?.kind, 128);
});

test('V5 mount falls back to the last valid root after a torn newer superblock', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }] });
  const fallback = image.bytes.slice();
  const newer = fallback.slice(16, 144);
  const newerView = new DataView(newer.buffer);
  newerView.setBigUint64(8, 2n, true);
  newerView.setBigUint64(16, 0n, true);
  newer.set(digestDomain('superblock', newer.slice(0, 96)).slice(7).match(/../g).map((value) => Number.parseInt(value, 16)), 96);
  fallback.set(newer, 144);
  const result = inspectKnowledgeImageV5(fallback);
  assert.equal(result.activeSuperblock, 'A');
  assert.equal(result.stateRoot, image.stateRoot);
});

test('V4 migration is deterministic and preserves block evidence mappings', async () => {
  const v4 = await buildPack([
    { id: 'policy-a', heading: 'Retention', namespace: 'compliance', text: 'Retain records for seven years.' },
    { id: 'policy-b', namespace: 'compliance', text: 'Delete expired records securely.' },
  ]);
  const first = await migrateV4ToV5(v4);
  const second = await migrateV4ToV5(v4);
  assert.deepEqual([...first.image], [...second.image]);
  assert.deepEqual(first.receipt, second.receipt);
  assert.equal(first.receipt.objectMappings.length, 2);
  assert.equal(first.receipt.sourceVersion, 4);
  assert.equal(first.receipt.sourceDigest, `sha256-${hex(await import('node:crypto').then(({ createHash }) => createHash('sha256').update(v4).digest()))}`);
  assert.equal(first.receipt.stateRoot, inspectKnowledgeImageV5(first.image).stateRoot);
  for (const mapping of first.receipt.objectMappings) {
    assert.match(mapping.sourceObject, /^sha256-[0-9a-f]{64}$/);
    assert.match(mapping.chunkObject, /^sha256-[0-9a-f]{64}$/);
  }

  const corrupted = v4.slice();
  corrupted[corrupted.length - 1] ^= 0x01;
  await assert.rejects(migrateV4ToV5(corrupted), /digest|corrupt|mismatch/i);
});

function nestedArrays(depth) {
  return Uint8Array.from([...Array(depth).fill(0x81), 0xf6]);
}

function nestedMaps(depth) {
  const bytes = [];
  for (let i = 0; i < depth; i += 1) bytes.push(0xa1, 0x61, 0x61);
  bytes.push(0xf6);
  return Uint8Array.from(bytes);
}

test('V5 CBOR accepts nesting at the limit and rejects one level past it', () => {
  decodeCbor(nestedArrays(V5_MAX_CBOR_DEPTH));
  decodeCbor(nestedMaps(V5_MAX_CBOR_DEPTH));
  assert.throws(() => decodeCbor(nestedArrays(V5_MAX_CBOR_DEPTH + 1)), /V5 CBOR nesting exceeds the limit/);
  assert.throws(() => decodeCbor(nestedMaps(V5_MAX_CBOR_DEPTH + 1)), /V5 CBOR nesting exceeds the limit/);
});

test('canonicalCbor rejects bigints outside the 64-bit CBOR range instead of wrapping', () => {
  assert.throws(() => canonicalCbor(1n << 64n), /V5 CBOR integer exceeds 64-bit range/);
  assert.throws(() => canonicalCbor((1n << 64n) + (1n << 32n)), /V5 CBOR integer exceeds 64-bit range/);
  assert.throws(() => canonicalCbor(-(1n << 64n) - 1n), /V5 CBOR integer exceeds 64-bit range/);
  assert.throws(
    () =>
      createKnowledgeImageV5({
        objects: [
          {
            kind: 'chunk',
            bytes: new Uint8Array([1]),
            meta: { amount: (1n << 64n) + (1n << 32n) },
          },
        ],
      }),
    /V5 CBOR integer exceeds 64-bit range/
  );
  assert.equal(decodeCanonicalCbor(canonicalCbor((1n << 64n) - 1n)), (1n << 64n) - 1n);
  assert.equal(decodeCanonicalCbor(canonicalCbor(-(1n << 64n))), -(1n << 64n));
});
