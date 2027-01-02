import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import {
  coversPlan,
  inspectCoverShape,
  selectCover,
} from '../dist/experimental/kar/cover.js';
import {
  createKarSession,
  evaluateKar,
  explainKarResult,
} from '../dist/experimental/kar/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { permits: 'F_S', qualifies: 'F_Q' },
    depth: 1,
    cardinalityBound: 3,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['r1'],
      F_O: [],
      F_Q: ['r2'],
      F_T: [],
      F_A: [],
    },
    floors: {
      F_S: '1',
      F_O: '0',
      F_Q: '1',
      F_T: '0',
      F_A: '0',
    },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 256,
    },
    lexical: null,
    ...overrides,
  };
}

function makeAdmission(overrides = {}) {
  return {
    evidenceId: 'e1',
    frontier: 'F_S',
    anchorId: 'n1',
    applicable: true,
    requirements: ['r1'],
    path: [],
    ...overrides,
  };
}

test('skipping unused tokenization preserves non-string text validation across all entry points and profiles', () => {
  const admissions = [
    makeAdmission({ evidenceId: 'e1', frontier: 'F_S', requirements: ['r1'] }),
    makeAdmission({ evidenceId: 'e2', frontier: 'F_Q', requirements: ['r2'] }),
  ];
  const badTexts = new Map([
    ['e1', 'valid text'],
    ['e2', 42],
  ]);

  for (const profile of [
    'minimum-cover',
    'exp1-lexicographic',
    'minimum-cover-redundancy-v1',
  ]) {
    const plan = makePlan({ profile });
    assert.throws(
      () => selectCover(plan, admissions, badTexts),
      /texts map values must be strings/i
    );
    assert.throws(
      () => inspectCoverShape(plan, admissions, badTexts),
      /texts map values must be strings/i
    );
  }

  const plan = makePlan({ profile: 'minimum-cover' });
  assert.throws(
    () => coversPlan(plan, admissions, badTexts, ['e1', 'e2']),
    /texts map values must be strings/i
  );
});

test('minimum-cover-redundancy-v1 still tokenizes passages and chooses lowest-redundancy cover', () => {
  const plan = makePlan({
    profile: 'minimum-cover-redundancy-v1',
    cardinalityBound: 2,
    requirements: {
      F_S: ['r1'],
      F_O: [],
      F_Q: ['r2'],
      F_T: [],
      F_A: [],
    },
  });
  const admissions = [
    makeAdmission({ evidenceId: 'e1', frontier: 'F_S', requirements: ['r1'] }),
    makeAdmission({ evidenceId: 'e2', frontier: 'F_Q', requirements: ['r2'] }),
    makeAdmission({ evidenceId: 'e3', frontier: 'F_Q', requirements: ['r2'] }),
  ];
  const texts = new Map([
    ['e1', 'Alpha Beta Gamma'],
    ['e2', 'alpha beta gamma'], // Jaccard = 1 with e1
    ['e3', 'delta epsilon zeta'], // Jaccard = 0 with e1
  ]);

  const outcome = selectCover(plan, admissions, texts);
  assert.equal(outcome.status, 'SATISFIED');
  assert.deepEqual(outcome.evidenceIds, ['e1', 'e3']);
  assert.deepEqual(outcome.decision.redundancy, {
    numerator: 0,
    denominator: 1,
  });

  // Same admissions under minimum-cover pick lexicographically first mask winner (e1, e2)
  const minCover = selectCover(
    makePlan({ profile: 'minimum-cover', cardinalityBound: 2 }),
    admissions,
    texts
  );
  assert.equal(minCover.status, 'SATISFIED');
  assert.deepEqual(minCover.evidenceIds, ['e1', 'e2']);
  assert.equal(minCover.decision.redundancy, undefined);

  // inspectCoverShape and coversPlan work identically without redundancy scoring
  const shape = inspectCoverShape(plan, admissions, texts);
  assert.equal(shape.candidates, 3);
  assert.equal(shape.distinctRequirementMasks, 2);
  assert.equal(coversPlan(plan, admissions, texts, ['e1', 'e3']), true);
  assert.equal(coversPlan(plan, admissions, texts, ['e1']), false);
});

test('explainKarResult memoizes necessity per evidenceId across multiple frontiers without changing results', () => {
  const docs = [
    {
      source: 'doc-a.txt',
      text: 'Document A covers both S and Q requirements.',
    },
    {
      source: 'doc-b.txt',
      text: 'Document B covers S and Q requirements too.',
    },
    {
      source: 'doc-c.txt',
      text: 'Document C covers an optional extra requirement.',
    },
  ];
  const image = createKnowledgeImageV5({
    actor: 'kar-explain-memo-test',
    sequence: 1,
    objects: docs.map((doc) => ({
      kind: 'chunk',
      bytes: encoder.encode(doc.text),
      meta: { source: doc.source },
    })),
  });
  const evidence = image.objects.map((object) => ({
    id: object.id,
    text: decoder.decode(object.bytes),
  }));
  evidence.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const projection = { version: 1, evidence };
  const knowledgeRoot = digest(projection);
  const bySource = new Map(
    image.objects.map((object) => [object.meta.source, object.id])
  );

  const idA = bySource.get('doc-a.txt');
  const idB = bySource.get('doc-b.txt');
  const idC = bySource.get('doc-c.txt');

  const graph = {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'test', note: 'multi-frontier-necessity' },
    nodes: [{ id: 'root' }, { id: 'n_s' }, { id: 'n_q' }],
    relations: [
      { id: 'r-s', from: 'root', relation: 'permits', to: 'n_s' },
      { id: 'r-q', from: 'root', relation: 'qualifies', to: 'n_q' },
    ],
    bindings: [
      // idA is necessary (unique cover for req-s1 and req-q1 across both frontiers)
      { id: 'b1', nodeId: 'n_s', evidenceId: idA, requirements: ['req-s1'] },
      { id: 'b2', nodeId: 'n_q', evidenceId: idA, requirements: ['req-q1'] },
      // idB is selected by exp1-lexicographic to maximize F_S/F_Q count,
      // but floors (0.5) still pass without idB -> necessary === false on both frontiers
      { id: 'b3', nodeId: 'n_s', evidenceId: idB, requirements: ['req-s2'] },
      { id: 'b4', nodeId: 'n_q', evidenceId: idB, requirements: ['req-q2'] },
      // idC is unselected (redundant with idB and cardinalityBound = 2)
      { id: 'b5', nodeId: 'n_s', evidenceId: idC, requirements: ['req-s2'] },
    ],
  };

  const sidecar = {
    version: 1,
    stateRoot: image.stateRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
    knowledgeRoot,
    graph,
  };

  const plan = makePlan({
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'root', queryTerm: 'root' }],
    },
    cardinalityBound: 2,
    requirements: {
      F_S: ['req-s1', 'req-s2'],
      F_O: [],
      F_Q: ['req-q1', 'req-q2'],
      F_T: [],
      F_A: [],
    },
    floors: {
      F_S: '0.5',
      F_O: '0',
      F_Q: '0.5',
      F_T: '0',
      F_A: '0',
    },
    profile: 'exp1-lexicographic',
  });

  const session = createKarSession({ image: image.bytes, graph: sidecar });
  const evaluated = evaluateKar(session, {
    proposition: 'Test multi-frontier',
    plan,
  });
  assert.equal(evaluated.status, 'SATISFIED');
  assert.equal(evaluated.selectedEvidence.length, 2);

  const explained = explainKarResult(session, evaluated);
  assert.equal(explained.status, 'SATISFIED');

  // Every selected evidenceId that appears on multiple frontiers must have
  // consistent necessity across all of its frontier witness rows.
  const rowsById = new Map();
  for (const row of explained.evidence) {
    const list = rowsById.get(row.evidenceId) ?? [];
    list.push(row);
    rowsById.set(row.evidenceId, list);
  }

  for (const [id, rows] of rowsById.entries()) {
    const isSelected = evaluated.certificate.evidenceIds.includes(id);
    for (const row of rows) {
      assert.equal(row.selected, isSelected);
      if (isSelected) {
        // With floor 0.5 and 2 selected items each covering 1 of 2 requirements on F_S and F_Q,
        // removing either selected item still leaves 1/2 >= 0.5 on both frontiers.
        assert.equal(row.necessaryForSelectedSet, false);
        assert.equal(
          row.reason,
          'kept by the profile order; the floors still pass without it'
        );
      } else {
        assert.equal(row.necessaryForSelectedSet, null);
        assert.equal(row.reason, 'left out of the selected set');
      }
    }
  }

  // With floor 1, both selected items are necessary on every frontier they appear in.
  const strictPlan = makePlan({
    ...plan,
    floors: { F_S: '1', F_O: '0', F_Q: '1', F_T: '0', F_A: '0' },
  });
  const strictEval = evaluateKar(session, {
    proposition: 'Test multi-frontier strict',
    plan: strictPlan,
  });
  assert.equal(strictEval.status, 'SATISFIED');
  const strictExplained = explainKarResult(session, strictEval);
  const selectedRows = strictExplained.evidence.filter((row) => row.selected);
  assert.equal(selectedRows.length, 4); // 2 selected IDs x 2 frontiers
  for (const row of selectedRows) {
    assert.equal(row.necessaryForSelectedSet, true);
    assert.match(row.reason, /^required for this set; contributes /);
  }
});
