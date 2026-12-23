import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeSyncMergeV5,
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  planKnowledgeSyncMergeV5,
  verifyKnowledgeMergePlanV5,
} from '../dist/index.js';

function createDivergentBranches() {
  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }],
  });
  const localBytes = new TextEncoder().encode('local');
  const remoteBytes = new TextEncoder().encode('remote');
  const localSeed = createKnowledgeImageV5({
    baseImage: base,
    actor: 'local',
    objects: [{ kind: 'chunk', bytes: localBytes, meta: { branch: 'local' } }],
  });
  const remoteSeed = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: remoteBytes, meta: { branch: 'remote' } }],
  });
  const localObject = localSeed.objects.find(
    (object) => !base.objects.some((baseObject) => baseObject.id === object.id),
  );
  const remoteObject = remoteSeed.objects.find(
    (object) => !base.objects.some((baseObject) => baseObject.id === object.id),
  );
  const local = createKnowledgeImageV5({
    baseImage: base,
    actor: 'local',
    objects: [{ kind: 'chunk', bytes: localBytes, meta: { branch: 'local' } }],
    events: [
      {
        version: 1,
        parents: [base.commitDigest],
        actor: 'local',
        actorCounter: 1,
        kind: 'object.update',
        target: base.objects[0].id,
        payload: localObject.id,
        provenance: { branch: 'local' },
      },
    ],
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: remoteBytes, meta: { branch: 'remote' } }],
    events: [
      {
        version: 1,
        parents: [base.commitDigest],
        actor: 'remote',
        actorCounter: 1,
        kind: 'object.update',
        target: base.objects[0].id,
        payload: remoteObject.id,
        provenance: { branch: 'remote' },
      },
    ],
  });
  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  assert.deepEqual(
    plan.conflicts.map((conflict) => conflict.kind),
    ['event-target', 'view'],
  );
  return { base, local, remote, plan };
}

test('verifyKnowledgeMergePlanV5 rejects non-objects, inherited fields, sparse arrays, and unsorted/duplicate conflicts', () => {
  const { plan } = createDivergentBranches();

  for (const invalid of [null, undefined, 'plan', 42, []]) {
    assert.throws(
      () => verifyKnowledgeMergePlanV5(invalid),
      /V5 merge plan root mismatch/,
    );
  }

  // Inherited plan fields must be rejected.
  const inheritedPlan = Object.create(plan);
  assert.throws(
    () => verifyKnowledgeMergePlanV5(inheritedPlan),
    /V5 merge plan root mismatch/,
  );

  // Sparse digest lists must not bypass validation via Array.prototype.some.
  const sparseIds = [...plan.localOnlyObjectIds];
  sparseIds.length = sparseIds.length + 1;
  assert.throws(
    () => verifyKnowledgeMergePlanV5({ ...plan, localOnlyObjectIds: sparseIds }),
    /Invalid V5 merge digest list/,
  );

  // Sparse parents array in summary must be rejected.
  const sparseParents = [...plan.local.parents];
  sparseParents.length = sparseParents.length + 1;
  assert.throws(
    () => verifyKnowledgeMergePlanV5({ ...plan, local: { ...plan.local, parents: sparseParents } }),
    /Malformed V5 merge summary/,
  );

  // Inherited keyringRoot on a summary must be rejected.
  const inheritedSummary = Object.assign(
    Object.create({ keyringRoot: 'sha256-' + 'a'.repeat(64) }),
    plan.local,
  );
  assert.throws(
    () => verifyKnowledgeMergePlanV5({ ...plan, local: inheritedSummary }),
    /Malformed V5 merge summary/,
  );

  // Unsorted conflicts must be rejected even if planRoot is recomputed over them.
  const reversedConflicts = [plan.conflicts[1], plan.conflicts[0]];
  const reversedBody = {
    version: 1,
    relation: 'diverged',
    ancestor: plan.ancestor,
    local: plan.local,
    remote: plan.remote,
    localOnlyObjectIds: plan.localOnlyObjectIds,
    remoteOnlyObjectIds: plan.remoteOnlyObjectIds,
    localOnlyEventIds: plan.localOnlyEventIds,
    remoteOnlyEventIds: plan.remoteOnlyEventIds,
    conflicts: reversedConflicts,
  };
  assert.throws(
    () =>
      verifyKnowledgeMergePlanV5({
        ...reversedBody,
        planRoot: digestDomain('merge-plan', canonicalCbor(reversedBody)),
      }),
    /Malformed V5 merge conflict/,
  );

  // Duplicate conflicts must be rejected even if planRoot is recomputed over them.
  const dupConflicts = [plan.conflicts[0], plan.conflicts[0]];
  const dupBody = {
    ...reversedBody,
    conflicts: dupConflicts,
  };
  assert.throws(
    () =>
      verifyKnowledgeMergePlanV5({
        ...dupBody,
        planRoot: digestDomain('merge-plan', canonicalCbor(dupBody)),
      }),
    /Malformed V5 merge conflict/,
  );
});

test('applyKnowledgeSyncMergeV5 snapshots plan and resolution once and isolates authorize() mutations', () => {
  const { base, local, remote, plan } = createDivergentBranches();
  const baseDecisions = plan.conflicts.map((conflict) => ({
    kind: conflict.kind,
    key: conflict.key,
    choice: 'local',
  }));

  // Baseline merge choosing 'local' for all conflicts.
  const baseline = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan,
    resolution: { decisions: baseDecisions },
    authorize: () => true,
  });

  // 1. Mutating getters on decision.choice must be read once (no validation-vs-apply TOCTOU).
  let choiceReads = 0;
  const flakyDecisions = plan.conflicts.map((conflict, index) =>
    index === 0
      ? {
          kind: conflict.kind,
          key: conflict.key,
          extraField: 'should-be-stripped',
          get choice() {
            choiceReads += 1;
            return choiceReads === 1 ? 'local' : 'remote';
          },
        }
      : { kind: conflict.kind, key: conflict.key, choice: 'local' },
  );

  // 2. Mutating getters on options.plan after verification must not affect execution.
  let conflictsReads = 0;
  const flakyPlan = {
    ...plan,
    get conflicts() {
      conflictsReads += 1;
      return conflictsReads === 1 ? plan.conflicts : [];
    },
  };

  // 3. authorize() mutating its plan and resolution arguments must not alter the applied merge.
  let authorizedChoice = null;
  const hardened = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan: flakyPlan,
    resolution: { decisions: flakyDecisions },
    authorize: (authPlan, authResolution) => {
      authorizedChoice = authResolution.decisions[0].choice;
      authPlan.conflicts.length = 0;
      authPlan.localOnlyObjectIds.length = 0;
      authResolution.decisions[0].choice = 'remote';
      return true;
    },
  });

  assert.equal(choiceReads, 1);
  assert.equal(conflictsReads, 1);
  assert.equal(authorizedChoice, 'local');
  assert.equal(hardened.image.commitDigest, baseline.image.commitDigest);
  assert.equal(hardened.image.stateRoot, baseline.image.stateRoot);
  assert.deepEqual(hardened.resolution.decisions, baseDecisions);
  assert.equal('extraField' in hardened.resolution.decisions[0], false);
  assert.equal(hardened.plan.conflicts.length, 2);
});

test('applyKnowledgeSyncMergeV5 rejects malformed options, inherited fields, and sparse decisions', () => {
  const { base, local, remote, plan } = createDivergentBranches();
  const validDecisions = plan.conflicts.map((conflict) => ({
    kind: conflict.kind,
    key: conflict.key,
    choice: 'local',
  }));

  assert.throws(
    () => applyKnowledgeSyncMergeV5(local, remote, base, null),
    /Malformed V5 merge options/,
  );

  // Inherited options fields must be rejected.
  const inheritedOptions = Object.create({
    plan,
    resolution: { decisions: validDecisions },
    authorize: () => true,
  });
  assert.throws(
    () => applyKnowledgeSyncMergeV5(local, remote, base, inheritedOptions),
    /V5 merge authorize must be a function/,
  );

  // Non-string actor must be rejected.
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, base, {
        plan,
        resolution: { decisions: validDecisions },
        authorize: () => true,
        actor: 123,
      }),
    /V5 merge actor must be a string/,
  );

  // Inherited decision fields must be rejected.
  const inheritedDecision = Object.create(validDecisions[0]);
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, base, {
        plan,
        resolution: { decisions: [inheritedDecision, validDecisions[1]] },
        authorize: () => true,
      }),
    /decide every conflict exactly once/,
  );

  // Sparse decisions array must be rejected.
  const sparseDecisions = [...validDecisions];
  sparseDecisions.length = validDecisions.length + 1;
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, base, {
        plan,
        resolution: { decisions: sparseDecisions },
        authorize: () => true,
      }),
    /decide every conflict exactly once/,
  );
});

test('merge validation rejects prototype-stripped Error, Proxy-wrapped Error, and stripped DOMException objects', () => {
  const { base, local, remote, plan } = createDivergentBranches();
  const validDecisions = plan.conflicts.map((conflict) => ({
    kind: conflict.kind,
    key: conflict.key,
    choice: 'local',
  }));
  const validOptionsFields = {
    plan,
    resolution: { decisions: validDecisions },
    authorize: () => true,
  };
  const validResolutionFields = { decisions: validDecisions };

  const makeCases = (fields) => {
    const withFields = (target) => Object.assign(target, fields);

    const normalError = withFields(new Error('plain'));

    const strippedError = withFields(new Error('stripped'));
    Object.setPrototypeOf(strippedError, null);

    const spoofedTagError = withFields(new Error('spoof'));
    Object.defineProperty(spoofedTagError, Symbol.toStringTag, { value: 'Object' });
    Object.setPrototypeOf(spoofedTagError, null);

    const throwingTagError = withFields(new Error('throwing tag'));
    Object.defineProperty(throwingTagError, Symbol.toStringTag, {
      get() {
        throw new Error('tag boom');
      },
    });
    Object.setPrototypeOf(throwingTagError, null);

    const proxyNormalError = new Proxy(withFields(new Error('proxy-normal')), {});

    const strippedForProxy = withFields(new Error('proxy-stripped'));
    Object.setPrototypeOf(strippedForProxy, null);
    const proxyStrippedError = new Proxy(strippedForProxy, {});

    const cases = [
      normalError,
      strippedError,
      spoofedTagError,
      throwingTagError,
      proxyNormalError,
      proxyStrippedError,
    ];

    if (typeof DOMException === 'function') {
      const strippedDomException = withFields(new DOMException('stripped-dom'));
      Object.setPrototypeOf(strippedDomException, null);
      cases.push(strippedDomException);
    }

    return cases;
  };

  for (const invalidPlan of makeCases(plan)) {
    assert.throws(() => verifyKnowledgeMergePlanV5(invalidPlan), /V5 merge plan root mismatch/);
  }
  for (const invalidOptions of makeCases(validOptionsFields)) {
    assert.throws(
      () => applyKnowledgeSyncMergeV5(local, remote, base, invalidOptions),
      /Malformed V5 merge options/,
    );
  }
  for (const invalidResolution of makeCases(validResolutionFields)) {
    assert.throws(
      () =>
        applyKnowledgeSyncMergeV5(local, remote, base, {
          plan,
          resolution: invalidResolution,
          authorize: () => true,
        }),
      /Malformed V5 merge resolution/,
    );
  }

  // A null-prototype plain object is still accepted as a plain object.
  const nullProtoPlan = Object.assign(Object.create(null), plan);
  verifyKnowledgeMergePlanV5(nullProtoPlan);
});
