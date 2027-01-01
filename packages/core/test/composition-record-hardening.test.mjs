import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionRecord,
  parseCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const encoder = new TextEncoder();

function makeImage(actor, text) {
  return createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode(text), meta: { source: `${actor}.txt` } }],
  });
}

test('normalizeNested rejects tampered nested composition records and falsy compositionRoot claims', () => {
  const img = makeImage('nested-src', 'nested composition document');
  const child = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
  }).record;

  const tampered = { ...child, availability: 'digest' };
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'inner', kind: 'composition', record: tampered }],
      }),
    (err) => err.code === 'COMPOSITION_ROOT_MISMATCH'
  );

  for (const falsyRoot of ['', null, 0]) {
    assert.throws(
      () =>
        createCompositionRecord({
          availability: 'material',
          members: [
            {
              alias: 'inner',
              kind: 'composition',
              record: child,
              compositionRoot: falsyRoot,
            },
          ],
        }),
      (err) => err.code === 'COMPOSITION_DIGEST_MISMATCH'
    );
  }
});

test('KAR sidecar binding enforces knowledgeRoot and bound stateRoot/objectRoot/commitDigest in create, parse, and verify', () => {
  const img = makeImage('kar-host', 'kar evidence text');
  const graphBytes = encoder.encode('{"graph":"synthetic"}');
  const kr = 'sha256-' + '1'.repeat(64);
  const sr = 'sha256-' + '2'.repeat(64);
  const otherDigest = 'sha256-' + '9'.repeat(64);

  const validBinder = () => ({
    knowledgeRoot: kr,
    semanticRoot: sr,
    stateRoot: img.stateRoot,
    objectRoot: img.commit.objectRoot,
    commitDigest: img.commitDigest,
  });

  // Material KAR sidecar without karBinder must fail closed.
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        host: { kind: 'v5-image', bytes: img.bytes, knowledgeRoot: kr },
        members: [
          {
            alias: 'graph',
            kind: 'kar-sidecar',
            bytes: graphBytes,
            bindsTo: 'host',
            knowledgeRoot: kr,
            semanticRoot: sr,
          },
        ],
      }),
    (err) => err.code === 'COMPOSITION_KAR_UNBOUND'
  );

  // Binder returning mismatched stateRoot must fail closed during create.
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        host: { kind: 'v5-image', bytes: img.bytes, knowledgeRoot: kr },
        members: [{ alias: 'graph', kind: 'kar-sidecar', bytes: graphBytes, bindsTo: 'host' }],
        karBinder: () => ({ ...validBinder(), stateRoot: otherDigest }),
      }),
    (err) => err.code === 'COMPOSITION_KAR_UNBOUND'
  );

  // Valid creation succeeds, then verify fails closed if binder returns wrong commitDigest.
  const created = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: img.bytes, knowledgeRoot: kr },
    members: [{ alias: 'graph', kind: 'kar-sidecar', bytes: graphBytes, bindsTo: 'host' }],
    karBinder: validBinder,
  });
  const ok = verifyCompositionRecord(created.record, {
    hostBytes: img.bytes,
    members: { graph: { bytes: graphBytes } },
    karBinder: validBinder,
  });
  assert.equal(ok.ok, true);

  const badCommit = verifyCompositionRecord(created.record, {
    hostBytes: img.bytes,
    members: { graph: { bytes: graphBytes } },
    karBinder: () => ({ ...validBinder(), commitDigest: otherDigest }),
  });
  assert.equal(badCommit.ok, false);
  assert.equal(badCommit.code, 'COMPOSITION_KAR_UNBOUND');

  // parseCompositionRecord rejects KAR sidecar whose knowledgeRoot does not match host.knowledgeRoot.
  const forged = structuredClone(created.record);
  forged.members[0].knowledgeRoot = otherDigest;
  assert.throws(
    () => parseCompositionRecord(forged),
    (err) => err.code === 'COMPOSITION_KAR_UNBOUND'
  );
});

test('verifyCompositionRecord uses own-property lookups so alias toString works with empty members map and inherited material is ignored', () => {
  const img = makeImage('proto-safe', 'prototype alias safety');
  const created = createCompositionRecord({
    availability: 'digest',
    members: [{ alias: 'toString', kind: 'v5-image', bytes: img.bytes }],
  });

  const digestOnly = verifyCompositionRecord(created.record, { members: {} });
  assert.equal(digestOnly.ok, true);
  assert.deepEqual(digestOnly.members, [{ alias: 'toString', status: 'digest-bound' }]);

  // Inherited material key on options.members must be ignored rather than verified as supplied material.
  const inheritedMembers = Object.create({ toString: { bytes: img.bytes } });
  const inheritedVerdict = verifyCompositionRecord(created.record, {
    requireMaterial: true,
    members: inheritedMembers,
  });
  assert.equal(inheritedVerdict.ok, false);
  assert.equal(inheritedVerdict.code, 'COMPOSITION_INVALID');
});

test('composition records reject invalid host.kind, falsy knowledgeRoot, duplicate policy entries, sparse arrays, detached buffers, and support cross-realm/SharedArrayBuffer V4 packs', async () => {
  const img = makeImage('misc-check', 'misc validation check');

  // Invalid host.kind and falsy non-undefined knowledgeRoot
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        host: { kind: 'bogus', bytes: img.bytes },
        members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
      }),
    (err) => err.code === 'COMPOSITION_INVALID'
  );
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes, knowledgeRoot: '' }],
      }),
    (err) => err.code === 'COMPOSITION_INVALID'
  );

  // Duplicate policy entries and unknown policy keys
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
        policy: {
          default: 'deny',
          allow: [
            { alias: 'doc', kind: 'v5-image' },
            { alias: 'doc', kind: 'v5-image' },
          ],
        },
      }),
    (err) => err.code === 'COMPOSITION_POLICY_INVALID'
  );
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
        policy: { default: 'allow', extra: true },
      }),
    (err) => err.code === 'COMPOSITION_POLICY_INVALID'
  );

  // Sparse members array throws CompositionError cleanly
  const sparseMembers = [];
  sparseMembers[1] = { alias: 'doc', kind: 'v5-image', bytes: img.bytes };
  assert.throws(
    () => createCompositionRecord({ availability: 'material', members: sparseMembers }),
    (err) => err.code === 'COMPOSITION_INVALID'
  );

  // Detached Uint8Array throws CompositionError cleanly
  const detachedBuf = img.bytes.slice().buffer;
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'doc', kind: 'v5-image', bytes: detachedView }],
      }),
    (err) => err.code === 'COMPOSITION_INVALID'
  );

  // Cross-realm Uint8Array & SharedArrayBuffer-backed V4 pack both work cleanly
  const foreignImg = vm.runInNewContext('new Uint8Array(src)', { src: img.bytes });
  const packBytes = await buildPack([{ id: 'p1', text: 'shared array buffer v4 pack' }]);
  const sab = new SharedArrayBuffer(packBytes.byteLength);
  const sabPack = new Uint8Array(sab);
  sabPack.set(packBytes);

  const combined = createCompositionRecord({
    availability: 'material',
    members: [
      { alias: 'img', kind: 'v5-image', bytes: foreignImg },
      { alias: 'pack', kind: 'v4-pack', bytes: sabPack },
    ],
  });
  const verified = verifyCompositionRecord(combined.record, {
    members: {
      img: { bytes: foreignImg },
      pack: { bytes: sabPack },
    },
  });
  assert.equal(verified.ok, true);
});
