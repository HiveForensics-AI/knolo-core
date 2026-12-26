import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  deriveKiteWorld,
  labelKiteWorld,
} from '../dist/kite/index.js';
import { applyChanges, combinations } from '../dist/kite/counterfactual.js';

function makeScaledWorld(obligationCount, changeCount, maxChanges) {
  const obligations = [];
  for (let i = 0; i < obligationCount; i += 1) {
    obligations.push({
      id: `ob-${String(i).padStart(4, '0')}`,
      kind: 'record',
      met: i % 3 !== 0,
      sources: [`src-${i % 12}`],
      hitIds: i % 3 !== 0 ? [`h-${i}`] : [],
    });
  }
  const support = [];
  const oppose = [];
  const require = [];
  const conflicts = [];
  const completenessRules = [];
  const declarations = [];
  for (let i = 0; i < obligationCount; i += 1) {
    const id = obligations[i].id;
    if (i < 40 && i % 3 !== 0) support.push(id);
    if (i >= 40 && i < 60) oppose.push(id);
    if (i >= 60 && i < 160) require.push(id);
    if (i >= 160 && i < 240 && i + 1 < obligationCount) {
      conflicts.push({ left: id, right: obligations[i + 1].id });
    }
    if (i < 200) {
      const ruleId = `comp-${String(i).padStart(4, '0')}`;
      const collection = `col-${i % 20}`;
      completenessRules.push({ id: ruleId, collection, obligationId: id });
      declarations.push({ id: ruleId, collection, signed: i % 5 !== 0 });
    }
  }
  const changes = [];
  for (let i = 0; i < changeCount; i += 1) {
    changes.push({
      id: `chg-${String(i).padStart(3, '0')}`,
      obligationId: obligations[(i * 7) % obligationCount].id,
      kind: i % 2 === 0 ? 'retract' : 'amend',
    });
  }
  return {
    format: 'kite-world-1',
    question: 'Is large policy invariant?',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    asOf: null,
    obligations,
    rules: {
      format: 'kite-rules-1',
      proposition: 'policy-invariant',
      support,
      oppose,
      require,
      conflicts,
      completeness: completenessRules,
    },
    completeness: { declarations },
    changes,
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 4096,
      maxCounterfactualChanges: maxChanges,
      maxRetrievals: 64,
    },
  };
}

test('deriveKiteWorld matches per-world labelKiteWorld across duplicate targets, self-conflicts, and extra obligations', () => {
  const world = {
    format: 'kite-world-1',
    question: 'Does counterfactual derivation match every world label?',
    stateRoot: 'sha256-' + 'b'.repeat(64),
    semanticRoot: null,
    asOf: null,
    obligations: [
      {
        id: 'sup-1',
        kind: 'record',
        met: true,
        sources: ['s1'],
        hitIds: ['h1'],
      },
      { id: 'opp-1', kind: 'record', met: false, sources: ['s1'], hitIds: [] },
      {
        id: 'req-covered',
        kind: 'record',
        met: true,
        sources: ['s1'],
        hitIds: ['h2'],
      },
      {
        id: 'req-open',
        kind: 'record',
        met: true,
        sources: ['s1'],
        hitIds: ['h3'],
      },
      {
        id: 'c-left',
        kind: 'record',
        met: true,
        sources: ['s2'],
        hitIds: ['h4'],
      },
      {
        id: 'c-right',
        kind: 'record',
        met: false,
        sources: ['s2'],
        hitIds: [],
      },
      { id: 'self-c', kind: 'record', met: false, sources: ['s2'], hitIds: [] },
    ],
    rules: {
      format: 'kite-rules-1',
      proposition: 'edge-equivalence',
      support: ['sup-1', 'sup-1'],
      oppose: ['opp-1'],
      require: ['req-covered', 'req-open', 'req-covered', 'extra-ob'],
      conflicts: [
        { left: 'c-left', right: 'c-right' },
        { left: 'self-c', right: 'self-c' },
      ],
      completeness: [
        { id: 'decl-1', collection: 'col-1', obligationId: 'req-covered' },
      ],
    },
    completeness: {
      declarations: [{ id: 'decl-1', collection: 'col-1', signed: true }],
    },
    changes: [
      { id: 'chg-1', obligationId: 'sup-1', kind: 'retract' },
      { id: 'chg-2', obligationId: 'sup-1', kind: 'amend' },
      { id: 'chg-3', obligationId: 'opp-1', kind: 'amend' },
      { id: 'chg-4', obligationId: 'req-covered', kind: 'retract' },
      { id: 'chg-5', obligationId: 'req-open', kind: 'retract' },
      { id: 'chg-6', obligationId: 'c-right', kind: 'conflict' },
      { id: 'chg-7', obligationId: 'self-c', kind: 'amend' },
      { id: 'chg-8', obligationId: 'extra-ob', kind: 'amend' },
    ],
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 2048,
      maxCounterfactualChanges: 3,
      maxRetrievals: 64,
    },
  };

  const derived = deriveKiteWorld(world);
  const base = new Map(world.obligations.map((item) => [item.id, item.met]));
  const expectedWorlds = [];
  for (let size = 0; size <= 3; size += 1) {
    for (const subset of combinations(world.changes, size)) {
      const metMap = applyChanges(base, subset);
      const metSet = new Set(
        [...metMap.entries()]
          .filter((entry) => entry[1])
          .map((entry) => entry[0])
      );
      expectedWorlds.push({
        changeIds: subset.map((change) => change.id),
        label: labelKiteWorld(metSet, world),
      });
    }
  }

  assert.deepEqual(derived.worlds, expectedWorlds);
  assert.equal(derived.worldsChecked, expectedWorlds.length);
  assert.equal(derived.agrees, false);
  assert.deepEqual(derived.witness, ['chg-8']);

  // Invalid change still throws the exact KiteError path.
  const malformed = {
    ...world,
    changes: [{ id: 'bad', obligationId: 'sup-1', kind: 'invalid_kind' }],
  };
  assert.throws(
    () => deriveKiteWorld(malformed),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'changes[0].kind'
  );
});

test('deriveKiteWorld scales cleanly across hundreds of obligations and thousands of counterfactual variants', () => {
  const world = makeScaledWorld(150, 26, 3);
  const start = performance.now();
  const result = deriveKiteWorld(world);
  const elapsedMs = performance.now() - start;

  assert.equal(result.worldsChecked, 2952);
  assert.equal(result.variantsChecked, 2952);
  assert.equal(result.verdict, 'UNDERDETERMINED');
  assert.equal(result.baseWorld, 'UNDERDETERMINED');
  assert.ok(
    elapsedMs < 4000,
    `expected large KITE derivation to finish quickly, took ${elapsedMs.toFixed(1)}ms`
  );
});
