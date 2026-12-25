import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/knowledge_image_v5.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/knowledge_store_v5.node.js';
import { DurableKnowledgeWriterLeaseV5 } from '../dist/knowledge_lease_v5.node.js';

const encoder = new TextEncoder();

function makeTempDir() {
  return mkdtempSync(join(tmpdir(), 'knolo-lease-fence-'));
}

test('expired writer lease cannot overwrite a successor commit during commit()', () => {
  const dir = makeTempDir();
  try {
    const filePath = join(dir, 'store.v5');
    const base = createKnowledgeImageV5({
      actor: 'init',
      objects: [{ kind: 'chunk', bytes: encoder.encode('base'), meta: {} }],
    });

    let clock = 1000;
    let commitClockCalls = 0;
    let armed = false;
    let successorCommittedRoot = '';
    const store1 = DurableKnowledgeImageStoreV5.open(filePath, base, {
      lease: {
        ownerId: 'writer-1',
        ttlMs: 100,
        now: () => {
          if (armed) {
            commitClockCalls++;
            // Call 1 inside commit(): assertOpen() -> still active (t=1050).
            // Call 2 inside commit(): persist() -> lease expires and writer-2 commits.
            if (commitClockCalls === 2) {
              clock = 1200;
              const store2 = DurableKnowledgeImageStoreV5.open(
                filePath,
                undefined,
                {
                  lease: {
                    ownerId: 'writer-2',
                    ttlMs: 500,
                    now: () => clock,
                    recoverStale: true,
                  },
                }
              );
              const tx2 = store2.beginTransaction({ actor: 'writer-2' });
              tx2.addObject({
                kind: 'chunk',
                bytes: encoder.encode('writer-2-data'),
                meta: { writer: 'writer-2' },
              });
              const snap2 = tx2.commit();
              successorCommittedRoot = snap2.stateRoot;
              store2.close();
            }
          }
          return clock;
        },
      },
    });

    const tx1 = store1.beginTransaction({ actor: 'writer-1' });
    tx1.addObject({
      kind: 'chunk',
      bytes: encoder.encode('stale-writer-1-data'),
      meta: { writer: 'writer-1' },
    });
    armed = true;

    assert.throws(
      () => tx1.commit(),
      /V5 writer lease (ownership was lost|has expired)/
    );

    assert.ok(successorCommittedRoot);
    // Verify disk still holds writer-2's committed image, not writer-1's stale write.
    const verifyStore = DurableKnowledgeImageStoreV5.open(filePath, undefined, {
      lease: { ownerId: 'verifier', ttlMs: 500, now: () => 1300 },
    });
    assert.equal(verifyStore.stateRoot, successorCommittedRoot);
    const mounted = mountKnowledgeImageV5(verifyStore.snapshot().bytes);
    assert.equal(
      mounted.objects.some((o) => o.meta?.writer === 'writer-2'),
      true
    );
    assert.equal(
      mounted.objects.some((o) => o.meta?.writer === 'writer-1'),
      false
    );
    verifyStore.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('expired writer lease cannot overwrite a successor commit during fastForward()', () => {
  const dir = makeTempDir();
  try {
    const filePath = join(dir, 'store-ff.v5');
    const base = createKnowledgeImageV5({
      actor: 'init',
      objects: [{ kind: 'chunk', bytes: encoder.encode('base'), meta: {} }],
    });
    const remote1 = createKnowledgeImageV5({
      baseImage: base,
      actor: 'remote-1',
      objects: [{ kind: 'chunk', bytes: encoder.encode('r1'), meta: { r: 1 } }],
    });
    const remote2 = createKnowledgeImageV5({
      baseImage: base,
      actor: 'remote-2',
      objects: [{ kind: 'chunk', bytes: encoder.encode('r2'), meta: { r: 2 } }],
    });

    let clock = 1000;
    let calls = 0;
    const store1 = DurableKnowledgeImageStoreV5.open(filePath, base, {
      lease: {
        ownerId: 'writer-1',
        ttlMs: 100,
        now: () => {
          calls++;
          // Call 1: open() acquire
          // Call 2: open() persist()
          // Call 3: fastForward() assertOpen()
          // Call 4: fastForward() persist() -> expire & let writer-2 commit remote2
          if (calls === 4) {
            clock = 1200;
            const store2 = DurableKnowledgeImageStoreV5.open(filePath, undefined, {
              lease: {
                ownerId: 'writer-2',
                ttlMs: 500,
                now: () => clock,
                recoverStale: true,
              },
            });
            store2.fastForward(remote2);
            store2.close();
          }
          return clock;
        },
      },
    });

    assert.throws(
      () => store1.fastForward(remote1),
      /V5 writer lease (ownership was lost|has expired)/
    );

    const verifyStore = DurableKnowledgeImageStoreV5.open(filePath, undefined, {
      lease: { ownerId: 'verifier', ttlMs: 500, now: () => 1300 },
    });
    assert.equal(verifyStore.stateRoot, remote2.stateRoot);
    verifyStore.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('assertActive() fails closed with ownership-lost when lease link is removed', () => {
  const dir = makeTempDir();
  try {
    const leasePath = join(dir, 'store.v5.lock');
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: 'writer-1',
      ttlMs: 1000,
      now: () => 1000,
    });
    lease.assertActive();
    unlinkSync(leasePath);
    assert.throws(
      () => lease.assertActive(),
      /V5 writer lease ownership was lost/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
