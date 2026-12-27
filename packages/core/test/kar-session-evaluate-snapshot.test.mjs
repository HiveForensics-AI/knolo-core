import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import {
  createKarSession,
  evaluateKar,
  verifyKar,
} from '../dist/experimental/kar/index.js';

function buildFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-session-evaluate-snapshot-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('A guest may cancel before arrival.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  lodging:
    label: Lodging
  policy:
    label: Policy
evidence:
  policyDoc:
    source: policy.txt
relations:
  - from: lodging
    type: supports
    to: policy
bindings:
  - concept: policy
    evidence: policyDoc
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);

  const nodeId = compiled.sidecar.graph.relations[0].from;
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId, queryTerm: 'cancel' }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 1000,
    },
    lexical: null,
  };

  const session = createKarSession({
    image: image.bytes,
    graph: compiled.sidecar,
  });
  const proposition = 'Can a guest cancel?';
  return { image, sidecar: compiled.sidecar, session, plan, proposition };
}

test('evaluateKar snapshots input and plan once so getters cannot desync plan, planRoot, and certificate', () => {
  const { image, sidecar, session, plan, proposition } = buildFixture();
  const baseline = evaluateKar(session, { proposition, plan });
  assert.equal(baseline.status, 'SATISFIED');

  let fieldReads = 0;
  const toctouPlan = { ...plan };
  Object.defineProperty(toctouPlan, 'cardinalityBound', {
    enumerable: true,
    get() {
      fieldReads += 1;
      return fieldReads === 2 ? 0 : 4;
    },
  });

  const fromPlanGetter = evaluateKar(session, {
    proposition,
    plan: toctouPlan,
  });
  assert.equal(fieldReads, 1);
  assert.equal(fromPlanGetter.status, 'SATISFIED');
  assert.equal(fromPlanGetter.plan?.cardinalityBound, 4);
  assert.equal(fromPlanGetter.certificate.roots.planRoot, digest(plan));
  assert.equal(
    fromPlanGetter.certificate.roots.karRoot,
    baseline.certificate.roots.karRoot
  );
  assert.equal(
    verifyKar({
      image: image.bytes,
      graph: sidecar,
      proposition,
      plan,
      result: fromPlanGetter,
    }).ok,
    true
  );

  let inputPlanReads = 0;
  let inputPropReads = 0;
  const toctouInput = {
    get proposition() {
      inputPropReads += 1;
      return inputPropReads === 1 ? proposition : 'Tampered proposition';
    },
    get plan() {
      inputPlanReads += 1;
      return inputPlanReads === 1 ? plan : { ...plan, cardinalityBound: 0 };
    },
  };

  const fromInputGetters = evaluateKar(session, toctouInput);
  assert.equal(inputPropReads, 1);
  assert.equal(inputPlanReads, 1);
  assert.equal(fromInputGetters.proposition, proposition);
  assert.equal(fromInputGetters.plan?.cardinalityBound, 4);
  assert.equal(
    fromInputGetters.certificate.roots.queryRoot,
    digest(proposition)
  );
  assert.equal(fromInputGetters.certificate.roots.planRoot, digest(plan));
  assert.equal(
    fromInputGetters.certificate.roots.karRoot,
    baseline.certificate.roots.karRoot
  );
});

test('evaluateKar fails closed with PLAN_INVALID on throwing getters, revoked proxies, and inherited input fields', () => {
  const { session, plan, proposition } = buildFixture();

  const throwingPlan = { ...plan };
  Object.defineProperty(throwingPlan, 'cardinalityBound', {
    enumerable: true,
    get() {
      throw new Error('plan getter boom');
    },
  });
  const throwingPlanRes = evaluateKar(session, {
    proposition,
    plan: throwingPlan,
  });
  assert.equal(throwingPlanRes.status, 'PLAN_INVALID');
  assert.equal(throwingPlanRes.code, 'KAR_PLAN_INVALID');
  assert.equal(throwingPlanRes.plan, null);

  const throwingInput = {
    get proposition() {
      throw new Error('prop getter boom');
    },
    plan,
  };
  const throwingInputRes = evaluateKar(session, throwingInput);
  assert.equal(throwingInputRes.status, 'PLAN_INVALID');
  assert.equal(throwingInputRes.code, 'KAR_PLAN_INVALID');

  const { proxy: revokedPlan, revoke } = Proxy.revocable({}, {});
  revoke();
  const revokedRes = evaluateKar(session, { proposition, plan: revokedPlan });
  assert.equal(revokedRes.status, 'PLAN_INVALID');
  assert.equal(revokedRes.code, 'KAR_PLAN_INVALID');
  assert.equal(revokedRes.plan, null);

  const inheritedInput = Object.create({ proposition, plan });
  const inheritedRes = evaluateKar(session, inheritedInput);
  assert.equal(inheritedRes.status, 'PLAN_INVALID');
  assert.equal(inheritedRes.code, 'KAR_PLAN_INVALID');
  assert.equal(inheritedRes.plan, null);

  const nullRes = evaluateKar(session, null);
  assert.equal(nullRes.status, 'PLAN_INVALID');
  assert.equal(nullRes.code, 'KAR_PLAN_INVALID');
});
