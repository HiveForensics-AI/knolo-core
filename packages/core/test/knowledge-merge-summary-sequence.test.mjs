import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  planKnowledgeSyncMergeV5,
  syncSummaryRootV1,
  verifyKnowledgeMergePlanV5,
} from '../dist/index.js';

const enc = (text) => new TextEncoder().encode(text);
const MALFORMED = /Malformed V5 merge summary\./;

function buildPlan() {
  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: enc('base'), meta: {} }],
  });
  const child = (actor) =>
    createKnowledgeImageV5({
      baseImage: base,
      actor,
      objects: [{ kind: 'chunk', bytes: enc(actor), meta: { branch: actor } }],
      events: [
        {
          version: 1,
          parents: [base.commitDigest],
          actor,
          actorCounter: 1,
          kind: 'object.update',
          target: base.objects[0].id,
          payload: base.objects[0].id,
          provenance: { branch: actor },
        },
      ],
    });
  return planKnowledgeSyncMergeV5(child('local'), child('remote'), base);
}

// Re-seals the plan root so the verifier reaches the summary check.
function withLocal(plan, fields) {
  const { summaryRoot, ...rest } = plan.local;
  const local = {
    ...rest,
    ...fields,
    summaryRoot: syncSummaryRootV1({ ...rest, ...fields }),
  };
  const { planRoot, ...body } = { ...plan, local };
  return { ...body, planRoot: digestDomain('merge-plan', canonicalCbor(body)) };
}

const plan = buildPlan();

test('a merge plan from planKnowledgeSyncMergeV5 verifies', () => {
  verifyKnowledgeMergePlanV5(plan);
});

test('verifyKnowledgeMergePlanV5 rejects a summary sequence below 1', () => {
  for (const sequence of [0, -5]) {
    assert.throws(
      () => verifyKnowledgeMergePlanV5(withLocal(plan, { sequence })),
      MALFORMED,
      `sequence ${sequence}`
    );
  }
});

test('verifyKnowledgeMergePlanV5 rejects duplicated parents in a summary', () => {
  const [parent] = plan.local.parents;
  assert.throws(
    () =>
      verifyKnowledgeMergePlanV5(
        withLocal(plan, { parents: [parent, parent] })
      ),
    MALFORMED
  );
});

test('a summary with a sequence of 1 and one parent still verifies', () => {
  verifyKnowledgeMergePlanV5(
    withLocal(plan, { sequence: 1, parents: plan.local.parents.slice(0, 1) })
  );
});
