import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeSyncMergeV5,
  createKnowledgeImageV5,
  planKnowledgeSyncMergeV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('applyKnowledgeSyncMergeV5 produces identical merged state for bytes and mounted inputs and still rejects tampered image wrappers', () => {
  const ancestor = createKnowledgeImageV5({
    actor: 'init',
    objects: Array.from({ length: 20 }, (_, i) => ({
      kind: 'chunk',
      bytes: encoder.encode(`ancestor-chunk-${i}`),
      meta: { idx: i },
    })),
  });
  const local = createKnowledgeImageV5({
    baseImage: ancestor,
    actor: 'local',
    objects: [
      { kind: 'chunk', bytes: encoder.encode('local-addition'), meta: { side: 'local' } },
    ],
  });
  const remote = createKnowledgeImageV5({
    baseImage: ancestor,
    actor: 'remote',
    objects: [
      { kind: 'chunk', bytes: encoder.encode('remote-addition'), meta: { side: 'remote' } },
    ],
  });

  const plan = planKnowledgeSyncMergeV5(local.bytes, remote.bytes, ancestor.bytes);
  const decisions = plan.conflicts.map((c) => ({
    kind: c.kind,
    key: c.key,
    choice: 'local',
  }));
  const resFromBytes = applyKnowledgeSyncMergeV5(
    local.bytes,
    remote.bytes,
    ancestor.bytes,
    {
      plan,
      resolution: { decisions },
      authorize: () => true,
    }
  );
  const resFromMounted = applyKnowledgeSyncMergeV5(local, remote, ancestor, {
    plan,
    resolution: { decisions },
    authorize: () => true,
  });

  assert.equal(resFromMounted.image.stateRoot, resFromBytes.image.stateRoot);
  assert.equal(resFromMounted.image.commitDigest, resFromBytes.image.commitDigest);
  assert.deepEqual(resFromMounted.image.bytes, resFromBytes.image.bytes);

  // Tampered in-memory wrapper whose bytes were corrupted must still fail closed
  // because applyKnowledgeSyncMergeV5 normalizes each input once from .bytes.
  const tamperedBytes = local.bytes.slice();
  tamperedBytes[tamperedBytes.length - 1] ^= 0xff;
  const tamperedLocal = { ...local, bytes: tamperedBytes };
  assert.throws(() =>
    applyKnowledgeSyncMergeV5(tamperedLocal, remote, ancestor, {
      plan,
      resolution: { decisions },
      authorize: () => true,
    })
  );
});
