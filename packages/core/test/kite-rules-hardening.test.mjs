import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  KiteError,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteDelta,
  parseKiteRules,
} from '../dist/kite/index.js';
import { parseSemanticRoot } from '../dist/kite/rules.js';

const DIGEST = `sha256-${'ab'.repeat(32)}`;
const D1 = `sha256-${'1'.repeat(64)}`;
const D2 = `sha256-${'2'.repeat(64)}`;

const contract = {
  format: 'knolo-kite-contract-1',
  obligations: [
    { id: 'policy', kind: 'evidence', term: 'policy' },
    { id: 'approval', kind: 'authority', term: 'approval' },
  ],
};

function baseRules() {
  return {
    format: 'knolo-kite-rules-1',
    proposition: 'Approve deployment',
    support: ['policy'],
    oppose: [],
    require: ['approval'],
    conflicts: [],
    completeness: [
      { id: 'c1', collection: 'approvals', obligationId: 'approval' },
    ],
  };
}

test('objectKeys snapshots fields once so getter TOCTOU cannot forge parsed rules, declarations, changes, or delta', () => {
  const parsedRules = parseKiteRules(baseRules(), contract);

  // Declaration getter attempting to switch id after validation.
  let declIdReads = 0;
  const decl = { collection: 'approvals', signed: true };
  Object.defineProperty(decl, 'id', {
    enumerable: true,
    configurable: true,
    get() {
      declIdReads += 1;
      return declIdReads === 1 ? 'c1' : 'forged-id';
    },
  });
  const parsedComp = parseKiteCompleteness(
    { format: 'knolo-kite-completeness-1', declarations: [decl] },
    parsedRules
  );
  assert.equal(declIdReads, 1);
  assert.deepEqual(parsedComp.declarations, [
    { id: 'c1', collection: 'approvals', signed: true },
  ]);

  // Change getter attempting to switch id/kind/obligationId on later reads.
  let changeIdReads = 0;
  let changeKindReads = 0;
  let changeOblReads = 0;
  const change = {};
  Object.defineProperty(change, 'id', {
    enumerable: true,
    get: () => (++changeIdReads === 1 ? 'chg-1' : 'BAD ID!'),
  });
  Object.defineProperty(change, 'kind', {
    enumerable: true,
    get: () => (++changeKindReads === 1 ? 'retract' : 'forged'),
  });
  Object.defineProperty(change, 'obligationId', {
    enumerable: true,
    get: () => (++changeOblReads === 1 ? 'policy' : 'unknown'),
  });
  const parsedChanges = parseKiteChanges(
    { format: 'knolo-kite-changes-1', changes: [change] },
    contract
  );
  assert.equal(changeIdReads, 1);
  assert.equal(changeKindReads, 1);
  assert.equal(changeOblReads, 1);
  assert.deepEqual(parsedChanges.changes, [
    { id: 'chg-1', kind: 'retract', obligationId: 'policy' },
  ]);

  // Conflict getter attempting to switch left/right after validation.
  let leftReads = 0;
  let rightReads = 0;
  const pair = {};
  Object.defineProperty(pair, 'left', {
    enumerable: true,
    get: () => (++leftReads === 1 ? 'policy' : 'approval'),
  });
  Object.defineProperty(pair, 'right', {
    enumerable: true,
    get: () => (++rightReads === 1 ? 'approval' : 'approval'),
  });
  const rulesWithConflict = parseKiteRules(
    { ...baseRules(), conflicts: [pair] },
    contract
  );
  assert.equal(leftReads, 1);
  assert.equal(rightReads, 1);
  assert.deepEqual(rulesWithConflict.conflicts, [
    { left: 'policy', right: 'approval' },
  ]);

  // Delta getter read once.
  let fromReads = 0;
  const deltaInput = {
    format: 'knolo-kite-delta-1',
    toStateRoot: D2,
    retractedSources: ['a.md'],
    insertedCollections: ['approvals'],
    changedObligationIds: ['policy'],
  };
  Object.defineProperty(deltaInput, 'fromStateRoot', {
    enumerable: true,
    get: () => (++fromReads === 1 ? D1 : 'not-a-digest'),
  });
  const parsedDelta = parseKiteDelta(deltaInput);
  assert.equal(fromReads, 1);
  assert.equal(parsedDelta.fromStateRoot, D1);
});

test('parseKiteRules, parseKiteChanges, and parseKiteCompleteness validate contract and rules arguments', () => {
  const sparseObligations = new Array(1);
  const inheritedObligation = Object.create({ id: 'policy' });

  for (const badContract of [
    null,
    undefined,
    [],
    {},
    { obligations: null },
    { obligations: sparseObligations },
    { obligations: [null] },
    { obligations: [inheritedObligation] },
    { obligations: [{ id: '' }] },
  ]) {
    assert.throws(
      () => parseKiteRules(baseRules(), badContract),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
    assert.throws(
      () =>
        parseKiteChanges(
          { format: 'knolo-kite-changes-1', changes: [] },
          badContract
        ),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
  }

  const sparseRules = new Array(1);
  const inheritedRule = Object.assign(Object.create({ id: 'c1' }), {
    collection: 'approvals',
  });
  for (const badRules of [
    null,
    undefined,
    [],
    {},
    { completeness: null },
    { completeness: sparseRules },
    { completeness: [inheritedRule] },
    {
      completeness: [
        { id: 'c1', collection: 'a', obligationId: 'approval' },
        { id: 'c1', collection: 'b', obligationId: 'approval' },
      ],
    },
  ]) {
    assert.throws(
      () =>
        parseKiteCompleteness(
          { format: 'knolo-kite-completeness-1', declarations: [] },
          badRules
        ),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
  }
});

test('parseSemanticRoot accepts cross-realm and SharedArrayBuffer Uint8Arrays and rejects detached buffers', () => {
  const payload = new TextEncoder().encode(
    JSON.stringify({ semanticRoot: DIGEST })
  );

  // Cross-realm Uint8Array (with non-zero byteOffset).
  const crossRealm = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length + 4); const v = new Uint8Array(b, 2, src.length); v.set(src); return v; }'
  )(payload);
  assert.equal(crossRealm instanceof Uint8Array, false);
  assert.equal(parseSemanticRoot(crossRealm), DIGEST);

  // SharedArrayBuffer-backed Uint8Array.
  const sab = new SharedArrayBuffer(payload.length + 2);
  const sharedView = new Uint8Array(sab, 1, payload.length);
  sharedView.set(payload);
  assert.equal(parseSemanticRoot(sharedView), DIGEST);

  // Detached ArrayBuffer must fail cleanly with KiteError('KITE_GRAPH_INVALID').
  const detached = new Uint8Array(payload);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  assert.throws(
    () => parseSemanticRoot(detached),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'graph'
  );
});

test('conflictsOf uses length-prefixed deduplication so NUL-bearing ids cannot falsely collide', () => {
  const nulContract = {
    format: 'knolo-kite-contract-1',
    obligations: [
      { id: 'a\0b', kind: 'evidence', term: 't1' },
      { id: 'c', kind: 'evidence', term: 't2' },
      { id: 'a', kind: 'evidence', term: 't3' },
      { id: 'b\0c', kind: 'evidence', term: 't4' },
    ],
  };
  const parsed = parseKiteRules(
    {
      format: 'knolo-kite-rules-1',
      proposition: 'NUL pair check',
      support: [],
      oppose: [],
      require: [],
      conflicts: [
        { left: 'a\0b', right: 'c' },
        { left: 'a', right: 'b\0c' },
      ],
      completeness: [],
    },
    nulContract
  );
  assert.deepEqual(parsed.conflicts, [
    { left: 'a', right: 'b\0c' },
    { left: 'a\0b', right: 'c' },
  ]);
});
