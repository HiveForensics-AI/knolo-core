import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CompositionError,
  createCompositionRecord,
  evaluateComposedKar,
  karCompositionBinder,
  openComposedSession,
  queryComposedSession,
} from '../dist/composition/index.js';
import {
  buildPack,
  createKnowledgeImageV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('openComposedSession snapshots material once to block getter TOCTOU swaps and post-open byte mutation', () => {
  const verifiedImg = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('trusted alpha payload'), meta: { tag: 'trusted' } }],
  });
  const evilImg = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('unverified evil payload'), meta: { tag: 'evil' } }],
  });

  const { record } = createCompositionRecord({
    members: [{ alias: 'image', kind: 'v5-image', bytes: verifiedImg.bytes }],
  });

  // Getter TOCTOU on material.members must read once and never swap verified bytes for evilImg.
  const mutableBytes = Uint8Array.from(verifiedImg.bytes);
  let membersReads = 0;
  const material = {};
  Object.defineProperty(material, 'members', {
    enumerable: true,
    get() {
      membersReads += 1;
      return membersReads === 1
        ? { image: { bytes: mutableBytes } }
        : { image: { bytes: evilImg.bytes } };
    },
  });

  const session = openComposedSession(record, material);
  assert.equal(membersReads, 1);

  // Mutating the caller buffer after openComposedSession must not affect the opened session.
  mutableBytes.fill(0);

  const queried = queryComposedSession(session, { eql: 'FROM chunk LIMIT 5' });
  assert.equal(queried.results.length, 1);
  assert.equal(queried.results[0].status, 'queried');
  assert.equal(queried.results[0].hits.length, 1);
  assert.equal(queried.results[0].hits[0].objectId, verifiedImg.objects[0].id);
});

test('queryComposedSession ignores prototype-inherited material.bytes and handles SharedArrayBuffer-backed V4 packs', async () => {
  const verifiedImg = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('trusted text'), meta: {} }],
  });
  const evilImg = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('evil text'), meta: {} }],
  });
  const { record: imgRecord } = createCompositionRecord({
    members: [{ alias: 'image', kind: 'v5-image', bytes: verifiedImg.bytes }],
  });
  const imgSession = openComposedSession(imgRecord, {
    members: { image: { bytes: verifiedImg.bytes } },
  });

  // Prototype-inherited bytes on a material entry must not be queried.
  imgSession.material = { image: Object.create({ bytes: evilImg.bytes }) };
  const inheritedRes = queryComposedSession(imgSession, { eql: 'FROM chunk LIMIT 1' });
  assert.equal(inheritedRes.results[0].status, 'not-queryable');

  // SharedArrayBuffer-backed Uint8Array V4 pack must work in openComposedSession and queryComposedSession.
  if (typeof SharedArrayBuffer !== 'undefined') {
    const built = await buildPack([{ text: 'shared memory pack verification', docId: 'doc-sab' }]);
    const rawPackBytes = built instanceof Uint8Array ? built : built.bytes;
    const sab = new SharedArrayBuffer(rawPackBytes.byteLength);
    const sabView = new Uint8Array(sab);
    sabView.set(rawPackBytes);
    const { record: packRecord } = createCompositionRecord({
      members: [{ alias: 'docs', kind: 'v4-pack', bytes: sabView }],
    });
    const packSession = openComposedSession(packRecord, {
      members: { docs: { bytes: sabView } },
    });
    const packQuery = queryComposedSession(packSession, { question: 'shared memory' });
    assert.equal(packQuery.results[0].status, 'queried');
    assert.ok(packQuery.results[0].hits.length >= 1);
  }
});

test('composition session APIs wrap malformed inputs and KAR binder errors as CompositionError', () => {
  const img = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('kar binder test'), meta: {} }],
  });
  const { record } = createCompositionRecord({
    members: [{ alias: 'image', kind: 'v5-image', bytes: img.bytes }],
  });
  const session = openComposedSession(record, {
    members: { image: { bytes: img.bytes } },
  });

  assert.throws(
    () => queryComposedSession(session, null),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  assert.throws(
    () => queryComposedSession(session, Object.create({ eql: 'FROM chunk LIMIT 1' })),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  assert.throws(
    () => evaluateComposedKar(session, null),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  assert.throws(
    () => karCompositionBinder(img.bytes, encoder.encode('{}')),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_KAR_UNBOUND'
  );
});
