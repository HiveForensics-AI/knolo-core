import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  buildReflexImageV1,
  buildReflexMRSFrontierV1,
  computeReflexMRSProblemDigestV1,
  enumerateReflexMRSSubsetsV1,
  openReflexSessionV1,
  optimizeMinimumReflexSetV1,
  selectReflexContextV1,
  validateReflexMRSProblemV1,
  verifyReflexSelectionReceiptV1,
} from '../dist/index.js';

function atomIdOf(atom) {
  return digestDomain(
    'object',
    canonicalCbor({
      kind: 'metadata',
      bytes: canonicalCbor(atom),
      meta: {
        reflex_namespace: atom.scope.namespace,
        reflex_role: 'atom',
        reflex_schema: 'knolo.reflex.atom/v1',
        reflex_type: atom.type,
      },
    })
  );
}

test('online MRS runtime selection enforces maxContextAtoms and agrees with mrsFrontier lookup', async () => {
  const atoms = [
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'intent',
      key: 'support.req',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { phrase: 'account recovery' },
    },
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'fact',
      key: 'support.short-a',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { a: 'x' },
    },
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'fact',
      key: 'support.short-b',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { b: 'y' },
    },
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'rule',
      key: 'support.compact',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { rule: 'verify two-factor token before reset' },
    },
  ];
  const ids = Object.fromEntries(
    atoms.map((atom) => [atom.key, atomIdOf(atom)])
  );
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms,
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.req'],
        triggerAtomKeys: ['support.req'],
        optionalAtomKeys: [
          'support.short-a',
          'support.short-b',
          'support.compact',
        ],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });

  const costs = {
    'support.req': 3,
    'support.short-a': 2,
    'support.short-b': 2,
    'support.compact': 5,
  };
  const countTokens = (text) => {
    let total = 0;
    for (const [key, cost] of Object.entries(costs)) {
      if (text.includes(key)) total += cost;
    }
    return total || 1;
  };
  const mrs = {
    intercept: 0,
    successThreshold: 0.9,
    contributionByAtomKey: {
      'support.req': 0.5,
      'support.short-a': 1.0,
      'support.short-b': 1.0,
      'support.compact': 2.5,
    },
  };
  const frontier = buildReflexMRSFrontierV1({
    atoms: atoms.map((atom) => ({
      id: ids[atom.key],
      tokenCost: costs[atom.key],
      contribution: mrs.contributionByAtomKey[atom.key],
    })),
    requiredAtomIds: [ids['support.req']],
    intercept: 0,
    successThreshold: 0.9,
    maxTokenCost: 100,
    maxSearchAtoms: 20,
  });

  const frontierSession = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    maxContextAtoms: 2,
    maxInputTokens: 100,
    tokenizerId: 'custom-cost-v1',
    countTokens,
    mrs,
    mrsFrontier: frontier,
  });
  const liveSession = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    maxContextAtoms: 2,
    maxInputTokens: 100,
    tokenizerId: 'custom-cost-v1',
    countTokens,
    mrs,
  });

  const fromFrontier = selectReflexContextV1(
    frontierSession,
    'account recovery'
  );
  const fromLive = selectReflexContextV1(liveSession, 'account recovery');

  assert.equal(fromFrontier.disposition, 'ready');
  assert.equal(fromLive.disposition, 'ready');
  assert.equal(fromLive.selectedAtomIds.length, 2);
  assert.deepEqual(fromLive.selectedAtomIds, fromFrontier.selectedAtomIds);
  assert.deepEqual(
    fromLive.selectedAtomIds,
    [ids['support.req'], ids['support.compact']].sort()
  );
  verifyReflexSelectionReceiptV1(
    liveSession,
    fromLive.receipt,
    'account recovery'
  );
});

test('online MRS skips an earlier bundle exceeding maxContextAtoms and selects a later compatible bundle', async () => {
  const atoms = [
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'intent',
      key: 'support.trigger',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { phrase: 'billing refund' },
    },
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'rule',
      key: 'support.rule-a',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { rule: 'a' },
    },
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'rule',
      key: 'support.rule-b',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { rule: 'b' },
    },
  ];
  const ids = Object.fromEntries(
    atoms.map((atom) => [atom.key, atomIdOf(atom)])
  );
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms,
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.a-wide',
        namespace: 'support',
        requiredAtomKeys: [
          'support.trigger',
          'support.rule-a',
          'support.rule-b',
        ],
        triggerAtomKeys: ['support.trigger'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.b-compact',
        namespace: 'support',
        requiredAtomKeys: ['support.trigger', 'support.rule-a'],
        triggerAtomKeys: ['support.trigger'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });

  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    maxContextAtoms: 2,
    maxInputTokens: 200,
    mrs: {
      intercept: 0,
      successThreshold: 0.7,
      contributionByAtomKey: {
        'support.trigger': 1.0,
        'support.rule-a': 1.0,
        'support.rule-b': 1.0,
      },
    },
  });

  const selection = selectReflexContextV1(session, 'billing refund');
  assert.equal(selection.disposition, 'ready');
  assert.deepEqual(
    selection.selectedAtomIds,
    [ids['support.trigger'], ids['support.rule-a']].sort()
  );
  verifyReflexSelectionReceiptV1(session, selection.receipt, 'billing refund');
});

test('optimizeMinimumReflexSetV1 validates maxAtoms, ignores inherited maxAtoms, and preserves problem digests when omitted', () => {
  const baseProblem = {
    atoms: [
      { id: 'atom.a', tokenCost: 1, contribution: 1 },
      { id: 'atom.b', tokenCost: 1, contribution: 1 },
      { id: 'atom.c', tokenCost: 3, contribution: 2.5 },
    ],
    intercept: 0,
    successThreshold: 0.85,
  };

  // Without maxAtoms, {atom.a, atom.b} wins on lower token cost (2 < 3).
  const unbounded = optimizeMinimumReflexSetV1(baseProblem);
  assert.equal(unbounded.status, 'optimal');
  assert.deepEqual(unbounded.selectedAtomIds, ['atom.a', 'atom.b']);

  // With maxAtoms: 1, only single-atom {atom.c} is feasible.
  const bounded = optimizeMinimumReflexSetV1({ ...baseProblem, maxAtoms: 1 });
  assert.equal(bounded.status, 'optimal');
  assert.deepEqual(bounded.selectedAtomIds, ['atom.c']);
  assert.equal(bounded.enumeratedSubsets, 8);

  // With maxAtoms: 0, positive intercept satisfies threshold on the empty subset.
  const emptyAllowed = optimizeMinimumReflexSetV1({
    ...baseProblem,
    intercept: 2.5,
    maxAtoms: 0,
  });
  assert.equal(emptyAllowed.status, 'optimal');
  assert.deepEqual(emptyAllowed.selectedAtomIds, []);
  assert.equal(emptyAllowed.tokenCost, 0);

  // Required atoms exceeding maxAtoms fail closed as infeasible.
  const infeasible = optimizeMinimumReflexSetV1({
    ...baseProblem,
    requiredAtomIds: ['atom.a', 'atom.b'],
    maxAtoms: 1,
  });
  assert.equal(infeasible.status, 'infeasible');

  // Inherited maxAtoms on prototype must be ignored.
  const protoWithMaxAtoms = { maxAtoms: 0 };
  const inheritedProblem = Object.assign(
    Object.create(protoWithMaxAtoms),
    baseProblem
  );
  const inheritedEnum = enumerateReflexMRSSubsetsV1(inheritedProblem);
  assert.ok(
    inheritedEnum.subsets.some((entry) => entry.selectedAtomIds.length > 0)
  );

  // Malformed maxAtoms values fail closed.
  for (const bad of [-1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '2']) {
    assert.throws(
      () => validateReflexMRSProblemV1({ ...baseProblem, maxAtoms: bad }),
      /MRS maxAtoms must be a non-negative safe integer\./
    );
  }

  // Omitting maxAtoms vs undefined keeps identical problemDigest; setting maxAtoms domain-separates it.
  const digestOmitted = computeReflexMRSProblemDigestV1(baseProblem);
  const digestUndefined = computeReflexMRSProblemDigestV1({
    ...baseProblem,
    maxAtoms: undefined,
  });
  const digestBounded1 = computeReflexMRSProblemDigestV1({
    ...baseProblem,
    maxAtoms: 1,
  });
  const digestBounded2 = computeReflexMRSProblemDigestV1({
    ...baseProblem,
    maxAtoms: 2,
  });
  assert.equal(digestOmitted, digestUndefined);
  assert.notEqual(digestOmitted, digestBounded1);
  assert.notEqual(digestBounded1, digestBounded2);
});
