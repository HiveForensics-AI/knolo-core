import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeSyncMergeV5,
  createKnowledgeImageV5,
  planKnowledgeSyncMergeV5,
} from '../dist/index.js';

test('applyKnowledgeSyncMergeV5 snapshots resolution decisions once, enforces strict boolean authorize, and rejects exotic options', () => {
  const ancestor = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('base'), meta: {} },
    ],
  });
  const local = createKnowledgeImageV5({
    objects: [
      ...ancestor.objects,
      { kind: 'chunk', bytes: new TextEncoder().encode('local'), meta: {} },
    ],
    parents: [ancestor.commitDigest],
    sequence: ancestor.commit.sequence + 1,
    views: { primary: ancestor.stateRoot },
  });
  const remote = createKnowledgeImageV5({
    objects: [
      ...ancestor.objects,
      { kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} },
    ],
    parents: [ancestor.commitDigest],
    sequence: ancestor.commit.sequence + 1,
    views: { primary: local.stateRoot },
  });
  const plan = planKnowledgeSyncMergeV5(local, remote, ancestor);
  assert.ok(plan.conflicts.length >= 1);
  const viewConflict = plan.conflicts.find(
    (c) => c.kind === 'view' && c.key === 'primary'
  );
  assert.ok(viewConflict);
  const otherDecisions = plan.conflicts
    .filter((c) => !(c.kind === 'view' && c.key === 'primary'))
    .map((c) => ({ kind: c.kind, key: c.key, choice: 'local' }));

  // 1. Truthy non-boolean authorize return value must be rejected
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, ancestor, {
        plan,
        resolution: {
          decisions: [
            {
              kind: viewConflict.kind,
              key: viewConflict.key,
              choice: 'local',
            },
            ...otherDecisions,
          ],
        },
        authorize: () => 'yes',
      }),
    /authorization rejected/i
  );

  // 2. Getter TOCTOU on decision.choice must not flip after validation
  let choiceReads = 0;
  const toctouDecision = {
    kind: viewConflict.kind,
    key: viewConflict.key,
  };
  Object.defineProperty(toctouDecision, 'choice', {
    enumerable: true,
    get() {
      choiceReads += 1;
      return choiceReads === 1 ? 'local' : 'remote';
    },
  });
  const merged = applyKnowledgeSyncMergeV5(local, remote, ancestor, {
    plan,
    resolution: { decisions: [toctouDecision, ...otherDecisions] },
    authorize: () => true,
  });
  assert.equal(choiceReads, 1);
  const resolvedView = merged.resolution.decisions.find(
    (d) => d.kind === 'view' && d.key === 'primary'
  );
  assert.equal(resolvedView?.choice, 'local');
  assert.equal(merged.image.commit.views.primary, ancestor.stateRoot);

  // 3. Binary Uint8Array with attached bytes/commit must still mount cleanly via raw bytes
  const rawLocal = new Uint8Array(local.bytes);
  rawLocal.bytes = new Uint8Array([1, 2, 3]);
  rawLocal.commit = {};
  const plannedFromBytes = planKnowledgeSyncMergeV5(rawLocal, remote, ancestor);
  assert.equal(plannedFromBytes.planRoot, plan.planRoot);
});
