import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPatchPack,
  buildPack,
  createPackFingerprint,
  createPatchPack,
  deserializePatchPack,
  mountPack,
  parseSidecar,
  validateSidecarForPack,
} from '../dist/index.js';

const docs = [
  { id: 'refund', heading: 'Refunds', text: 'Refunds take 14 days.' },
  { text: 'A document without an id. 환불은 14일.' },
  { id: 'hours', text: 'The office is closed on Sunday.' },
];
const mount = async (list) => mountPack({ src: await buildPack(list) });

// Written by the published @knolo/core 6.2.7 for a pack of these documents.
const fingerprint627 = 'fnv1a-511ad3bf';
const sidecar627 = JSON.stringify({
  version: 1,
  packFingerprint: fingerprint627,
  modelId: 'm',
  dimension: 2,
  metric: 'cosine',
  createdAt: '2026-12-20T00:00:00.000Z',
  blocks: [
    { blockId: 0, vector: [0, 1] },
    { blockId: 1, vector: [0, 1] },
    { blockId: 2, vector: [1, 0] },
  ],
});
const patch627 = `{"version":1,"baseFingerprint":"${fingerprint627}","ops":[{"op":"upsert","id":"new","ts":1,"actor":"a","doc":{"id":"new","text":"Parking is free."}}]}`;

const validate = (pack) =>
  validateSidecarForPack({
    sidecar: parseSidecar(sidecar627),
    pack,
    modelId: 'm',
  });
const readPatch = () =>
  deserializePatchPack(new TextEncoder().encode(patch627));

test('a sidecar and a patch pack from core 6.2.7 open with their pack', async () => {
  const pack = await mount(docs);
  validate(pack);
  const live = await applyPatchPack(pack, readPatch());
  assert.deepEqual(
    live.query('parking').map((hit) => hit.source),
    ['new']
  );
});

test('they are still refused for another pack', async () => {
  const changed = await mount([
    ...docs.slice(0, 2),
    { id: 'hours', text: 'The office is closed on Monday.' },
  ]);
  assert.throws(() => validate(changed), /pack fingerprint mismatch/);
  await assert.rejects(
    applyPatchPack(changed, readPatch()),
    /base fingerprint mismatch/
  );
});

test('the pack is read and checked once for both fingerprints', async () => {
  const { meta, docIds, blocks } = await mount(docs);
  let reads = 0;
  const pack = {
    meta,
    docIds,
    get blocks() {
      reads += 1;
      return reads === 1 ? ['another text'] : blocks;
    },
  };
  assert.throws(() => validate(pack), /pack fingerprint mismatch/);
  assert.equal(reads, 1);
});

test('new files get the fingerprint with lengths', async () => {
  const pack = await mount(docs);
  assert.notEqual(createPackFingerprint(pack), fingerprint627);
  assert.equal(
    createPatchPack(pack).baseFingerprint,
    createPackFingerprint(pack)
  );
});
