import assert from 'node:assert/strict';
import test from 'node:test';
import { expandQueryWithGraph } from '../dist/index.js';

test('expandQueryWithGraph preserves deterministic ordering, prefix truncation, duplicate node first-match, and own-property safety', () => {
  const nodes = [
    { id: 'n1', label: 'alpha' },
    { id: 'n2', label: 'alpha_beta' },
    { id: 'n3', label: 'target first' },
    { id: 'n3', label: 'target duplicate ignored' },
    { id: 'n4', label: 'gamma delta' },
  ];
  const edges = [
    { id: 'e2', from: 'n1', p: 'defined_as', to: 'n4', evidence: [0] },
    { id: 'e1', from: 'n1', p: 'is', to: 'n3', evidence: [0] },
    { id: 'e3', from: 'n2', p: 'mentions', to: 'n4', evidence: [0] },
  ];
  const labelToId = Object.assign(Object.create({ constructor: 'n1' }), {
    alpha: 'n1',
    alpha_beta: 'n2',
  });
  const out = { n1: ['e2', 'e1'], n2: ['e3'] };
  const pack = {
    claimGraph: { version: 1, nodes, edges, index: { labelToId, out } },
  };

  // Own-property check must ignore inherited Object.prototype keys like constructor
  assert.equal(expandQueryWithGraph(pack, 'constructor'), 'constructor');

  // Exact + prefix expansion picks first duplicate node 'n3' and deterministic code-unit sort
  const expanded = expandQueryWithGraph(pack, 'alpha', { maxExtraTerms: 10 });
  assert.equal(expanded, 'alpha delta first gamma target');
  assert.ok(!expanded.includes('duplicate'));
});

test('expandQueryWithGraph scales linearly on large claim graphs without O(V) node scans per edge', () => {
  const N = 10000;
  const nodes = [];
  const edges = [];
  const labelToId = {};
  const out = {};
  // Count reads instead of timing them, so the result is the same everywhere.
  let idReads = 0;
  for (let i = 0; i < N; i += 1) {
    const id = `n${String(i).padStart(5, '0')}`;
    const label = `term${String(i).padStart(5, '0')}`;
    nodes.push({
      get id() {
        idReads += 1;
        return id;
      },
      label,
    });
    labelToId[label] = id;
  }
  for (let i = 0; i < 40; i += 1) {
    const srcId = `n${String(i).padStart(5, '0')}`;
    out[srcId] = [];
    for (let j = 0; j < 20; j += 1) {
      const eid = `e_${i}_${j}`;
      const to = `n${String(N - 1 - ((i * 17 + j) % 500)).padStart(5, '0')}`;
      edges.push({ id: eid, from: srcId, p: 'defined_as', to, evidence: [0] });
      out[srcId].push(eid);
    }
  }
  const pack = {
    claimGraph: { version: 1, nodes, edges, index: { labelToId, out } },
  };
  const q = 'term0000 term0001 term0002 term0003 term0004';
  const result = expandQueryWithGraph(pack, q, { maxExtraTerms: 20 });
  assert.equal(
    result,
    'term0000 term0001 term0002 term0003 term0004 term09980 term09981 term09982 term09983 term09984 term09985 term09986 term09987 term09988 term09989 term09990 term09991 term09992 term09993 term09994 term09995 term09996 term09997 term09998 term09999'
  );
  assert.ok(
    idReads <= 3 * N,
    `read ${idReads} node ids for ${N} nodes; expected a few per node`
  );

  // Early return when no candidate nodes match
  idReads = 0;
  assert.equal(
    expandQueryWithGraph(pack, 'nonexistent_token'),
    'nonexistent_token'
  );
  assert.equal(idReads, 0);
});

test('expandQueryWithGraph still visits the first label when exact matches fill the candidate limit', () => {
  // maxExtraTerms 1 allows 4 candidates, and bravo..echo already use all of them.
  const labelToId = {
    bravo: 'n2',
    charlie: 'n3',
    delta: 'n4',
    echo: 'n5',
    alphabet: 'n1',
  };
  const nodes = [
    ...Object.entries(labelToId).map(([label, id]) => ({ id, label })),
    { id: 'n9', label: 'zulu' },
  ];
  const edges = [{ id: 'e1', from: 'n1', p: 'is', to: 'n9', evidence: [0] }];
  const pack = {
    claimGraph: {
      version: 1,
      nodes,
      edges,
      index: { labelToId, out: { n1: ['e1'] } },
    },
  };
  const query = 'alpha bravo charlie delta echo';
  assert.equal(
    expandQueryWithGraph(pack, query, { maxExtraTerms: 1 }),
    `${query} zulu`
  );
});
