import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anchorRoot,
  memberIdAnchors,
  resolveAnchor,
} from '../dist/experimental/kar/anchor.js';
import { KarError } from '../dist/experimental/kar/types.js';

test('anchor helpers read queryTerm, nodes elements, and nodeIds.has once to prevent getter TOCTOU', () => {
  // 1) Triple-read TOCTOU on witness.queryTerm.
  let qtReads = 0;
  const record = { nodeId: 'n1' };
  Object.defineProperty(record, 'queryTerm', {
    enumerable: true,
    get() {
      qtReads += 1;
      return qtReads === 1 ? 'term' : () => {};
    },
  });
  const resolved = resolveAnchor('query', new Set(['n1']), {
    mode: 'supplied',
    witness: [record],
  });
  assert.equal(qtReads, 1);
  assert.equal(resolved.commitment.witness[0].queryTerm, 'term');

  // 2) Double-read TOCTOU on rawNodes[i] in anchorRoot.
  let nodeReads = 0;
  const nodes = new Array(1);
  Object.defineProperty(nodes, 0, {
    enumerable: true,
    get() {
      nodeReads += 1;
      return nodeReads === 1 ? 'n1' : () => {};
    },
  });
  const root = anchorRoot({
    mode: 'recompute',
    procedure: 'member-id-v1',
    witness: null,
    nodes,
  });
  assert.equal(nodeReads, 1);
  assert.match(root, /^sha256-[0-9a-f]{64}$/);

  // 3) Getter TOCTOU on nodeIds.has.
  let hasReads = 0;
  const lookup = {};
  Object.defineProperty(lookup, 'has', {
    enumerable: true,
    get() {
      hasReads += 1;
      return hasReads === 1 ? (id) => id === 'n1' : undefined;
    },
  });
  assert.deepEqual(memberIdAnchors('n1 n2', lookup), ['n1']);
  assert.equal(hasReads, 1);
});

test('resolveAnchor rejects non-string query and anchorRoot enforces mode invariants and mutation guards', () => {
  for (const badQuery of [null, undefined, 123, {}]) {
    assert.throws(
      () =>
        resolveAnchor(badQuery, new Set(['n1']), {
          mode: 'supplied',
          witness: [{ nodeId: 'n1' }],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
    );
    assert.throws(
      () =>
        resolveAnchor(badQuery, new Set(['n1']), {
          mode: 'recompute',
          procedure: 'other',
        }),
      (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
    );
  }

  // Contradictory commitment modes must fail closed.
  for (const badCommitment of [
    { mode: 'recompute', procedure: null, witness: null, nodes: [] },
    { mode: 'recompute', procedure: 'member-id-v1', witness: [], nodes: [] },
    { mode: 'supplied', procedure: 'member-id-v1', witness: [], nodes: [] },
    { mode: 'supplied', procedure: null, witness: null, nodes: [] },
    { mode: null, procedure: 'x', witness: null, nodes: [] },
    { mode: null, procedure: null, witness: [], nodes: [] },
    { mode: null, procedure: null, witness: null, nodes: ['n1'] },
  ]) {
    assert.throws(
      () => anchorRoot(badCommitment),
      (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
    );
  }

  // Empty null commitment remains valid.
  assert.match(
    anchorRoot({ mode: null, procedure: null, witness: null, nodes: [] }),
    /^sha256-[0-9a-f]{64}$/
  );

  // Mid-iteration array length mutation is rejected.
  const growing = new Array(1);
  Object.defineProperty(growing, 0, {
    enumerable: true,
    get() {
      growing.push('n2');
      return 'n1';
    },
  });
  assert.throws(
    () =>
      anchorRoot({
        mode: 'recompute',
        procedure: 'member-id-v1',
        witness: null,
        nodes: growing,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
});
