import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  applyKnowledgeSyncMergeV5,
  createKnowledgeImageV5,
  planKnowledgeSyncMergeV5,
  verifyKnowledgeMergePlanV5,
} from '../dist/index.js';

function makeDiverged() {
  const ancestor = createKnowledgeImageV5({
    actor: 'base',
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }],
  });
  const local = createKnowledgeImageV5({
    baseImage: ancestor,
    actor: 'local',
    objects: [{ kind: 'source', bytes: new TextEncoder().encode('local-doc'), meta: {} }],
  });
  const remote = createKnowledgeImageV5({
    baseImage: ancestor,
    actor: 'remote',
    objects: [{ kind: 'source', bytes: new TextEncoder().encode('remote-doc'), meta: {} }],
  });
  return { ancestor, local, remote };
}

test('applyKnowledgeSyncMergeV5 requires strict boolean true from authorize, single-reads plan/options, and isolates authorize arguments', () => {
  const { ancestor, local, remote } = makeDiverged();
  const plan = planKnowledgeSyncMergeV5(local, remote, ancestor);
  const validResolution = {
    decisions: plan.conflicts.map((c) => ({ kind: c.kind, key: c.key, choice: 'local' })),
  };

  // Non-boolean truthy returns (including async () => false!) must be rejected
  for (const badAuth of [
    async () => false,
    async () => true,
    () => 'false',
    () => 1,
    () => ({}),
  ]) {
    assert.throws(
      () =>
        applyKnowledgeSyncMergeV5(local, remote, ancestor, {
          plan,
          resolution: validResolution,
          authorize: badAuth,
        }),
      /authorization rejected/i,
    );
  }

  // Single-read options.plan and plan fields protect against getter TOCTOU
  let planReads = 0;
  let conflictsReads = 0;
  const shiftyPlan = { ...plan };
  Object.defineProperty(shiftyPlan, 'conflicts', {
    enumerable: true,
    get() {
      conflictsReads += 1;
      return conflictsReads === 1 ? plan.conflicts : [{ kind: 'view', key: 'x', ancestor: null, local: [], remote: [] }];
    },
  });
  const shiftyOptions = {
    get plan() {
      planReads += 1;
      return planReads === 1 ? shiftyPlan : null;
    },
    resolution: validResolution,
    authorize: (p, r) => {
      // Mutating passed-in plan/resolution inside authorize must not affect execution or returned copies
      p.localOnlyObjectIds.length = 0;
      r.decisions.push({ kind: 'view', key: 'forged', choice: 'remote' });
      return true;
    },
  };
  const merged = applyKnowledgeSyncMergeV5(local, remote, ancestor, shiftyOptions);
  assert.equal(planReads, 1);
  assert.equal(conflictsReads, 1);
  assert.equal(merged.plan.localOnlyObjectIds.length, plan.localOnlyObjectIds.length);
  assert.equal(merged.resolution.decisions.length, validResolution.decisions.length);
  assert.equal(merged.image.objects.length, 3);
});

test('knowledge_merge_v5 rejects exotic built-ins, inherited images, detached buffers, and sparse arrays while accepting cross-realm Uint8Array', () => {
  const { ancestor, local, remote } = makeDiverged();
  const plan = planKnowledgeSyncMergeV5(local, remote, ancestor);

  // Exotic built-ins rejected (#2041)
  const strippedError = Object.assign(new Error('x'), plan);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), plan);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object', configurable: true });
  const argsObj = Object.assign((function () { return arguments; })(), plan);
  const weakRefObj = Object.assign(new WeakRef({}), plan);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    assert.throws(() => verifyKnowledgeMergePlanV5(exotic), /plan root mismatch/i);
  }

  // Inherited image bytes/commit rejected
  assert.throws(
    () => planKnowledgeSyncMergeV5(Object.create({ bytes: local.bytes, commit: local.commit }), remote, ancestor),
    /merge image/i,
  );

  // Detached ArrayBuffer rejected (Node 20 & 22 safe)
  const ab = local.bytes.buffer.slice(local.bytes.byteOffset, local.bytes.byteOffset + local.bytes.byteLength);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => planKnowledgeSyncMergeV5(detached, remote, ancestor), /detached/i);

  // Cross-realm Uint8Array accepted
  const crossLocal = vm.runInNewContext(`new Uint8Array(${JSON.stringify([...local.bytes])})`);
  const crossPlan = planKnowledgeSyncMergeV5(crossLocal, remote, ancestor);
  assert.equal(crossPlan.planRoot, plan.planRoot);

  // Sparse decisions array rejected
  const sparse = [];
  sparse.length = 1;
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, ancestor, {
        plan,
        resolution: { decisions: sparse },
        authorize: () => true,
      }),
    /Malformed V5 merge resolution/i,
  );

  // Whitespace-only actor rejected
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, ancestor, {
        plan,
        resolution: { decisions: [] },
        authorize: () => true,
        actor: '   ',
      }),
    /actor/i,
  );
});
