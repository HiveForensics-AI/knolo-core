import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteDelta,
  parseKiteRules,
} from '../dist/kite/index.js';

const D1 = `sha256-${'1'.repeat(64)}`;
const D2 = `sha256-${'2'.repeat(64)}`;

const contract = {
  format: 'knolo-kite-contract-1',
  obligations: [
    { id: 'policy', kind: 'evidence', source: 'policy.md' },
    { id: 'approval', kind: 'authority', source: 'approval.md' },
  ],
};

function baseRules() {
  return {
    format: 'knolo-kite-rules-1',
    proposition: 'Approve refund',
    support: ['policy'],
    oppose: [],
    require: ['policy'],
    conflicts: [],
    completeness: [
      { id: 'c1', collection: 'approvals', obligationId: 'approval' },
    ],
  };
}

test('KITE parsers reject sparse arrays across rules, completeness, changes, and delta', () => {
  const parsedRules = parseKiteRules(baseRules(), contract);

  const sparseSupport = Object.assign(new Array(2), { 1: 'policy' });
  assert.throws(
    () => parseKiteRules({ ...baseRules(), support: sparseSupport }, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const sparseConflicts = new Array(1);
  assert.throws(
    () =>
      parseKiteRules({ ...baseRules(), conflicts: sparseConflicts }, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const sparseCompletenessRules = new Array(1);
  assert.throws(
    () =>
      parseKiteRules(
        { ...baseRules(), completeness: sparseCompletenessRules },
        contract
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const sparseDecls = new Array(1);
  assert.throws(
    () =>
      parseKiteCompleteness(
        { format: 'knolo-kite-completeness-1', declarations: sparseDecls },
        parsedRules
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const sparseChanges = new Array(1);
  assert.throws(
    () =>
      parseKiteChanges(
        { format: 'knolo-kite-changes-1', changes: sparseChanges },
        contract
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const sparseRetracted = new Array(1);
  assert.throws(
    () =>
      parseKiteDelta({
        format: 'knolo-kite-delta-1',
        fromStateRoot: D1,
        toStateRoot: D2,
        retractedSources: sparseRetracted,
        insertedCollections: [],
        changedObligationIds: [],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  const sparseInserted = new Array(1);
  assert.throws(
    () =>
      parseKiteDelta({
        format: 'knolo-kite-delta-1',
        fromStateRoot: D1,
        toStateRoot: D2,
        retractedSources: [],
        insertedCollections: sparseInserted,
        changedObligationIds: [],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );
});

test('KITE parsers reject comma-joined own keys paired with inherited required fields', () => {
  const forgedDelta = Object.assign(
    Object.create({
      format: 'knolo-kite-delta-1',
      fromStateRoot: D1,
      toStateRoot: D2,
      retractedSources: [],
      insertedCollections: [],
      changedObligationIds: [],
    }),
    {
      'changedObligationIds,format,fromStateRoot,insertedCollections,retractedSources,toStateRoot': 1,
    }
  );
  assert.throws(
    () => parseKiteDelta(forgedDelta),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  const forgedRules = Object.assign(Object.create(baseRules()), {
    'completeness,conflicts,format,oppose,proposition,require,support': 1,
  });
  assert.throws(
    () => parseKiteRules(forgedRules, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Valid dense objects still parse cleanly.
  const validDelta = parseKiteDelta({
    format: 'knolo-kite-delta-1',
    fromStateRoot: D1,
    toStateRoot: D2,
    retractedSources: ['old.md'],
    insertedCollections: ['approvals'],
    changedObligationIds: ['policy'],
  });
  assert.equal(validDelta.fromStateRoot, D1);
  assert.deepEqual(validDelta.retractedSources, ['old.md']);
});
