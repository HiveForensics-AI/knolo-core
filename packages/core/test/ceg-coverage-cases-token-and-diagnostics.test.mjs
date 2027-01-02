import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coverageCasesFromDomainPack,
  domainPackRoot,
  interpretDomainPack,
} from '../dist/experimental/kar/authoring/index.js';

function makePlanTemplate() {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'nonempty',
    requirements: { F_O: [], F_S: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_O: '0', F_S: '1', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-01-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 100,
      maxClosureEdges: 100,
      maxFrontierEvidence: 100,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 100,
      maxCoverVisits: 100,
    },
    lexical: null,
  };
}

test('coverageCasesFromDomainPack accepts valid 129-to-200 char domain pack ids and template names matching interpretDomainPack', () => {
  const longId = 'domain-' + 'a'.repeat(150);
  const longTemplate = 'template-' + 'b'.repeat(150);
  const pack = {
    format: 'ceg-domain-1',
    id: longId,
    version: '1.0.0',
    conceptKinds: [],
    concepts: [],
    relations: [],
    rules: [],
    planTemplates: { [longTemplate]: makePlanTemplate() },
  };

  assert.equal(interpretDomainPack(pack).ok, true);

  const expandedAll = coverageCasesFromDomainPack({
    pack,
    proposition: 'Does the agreement apply?',
  });
  assert.equal(expandedAll.ok, true);
  if (expandedAll.ok) {
    assert.equal(expandedAll.domainPack.id, longId);
    assert.equal(expandedAll.domainPack.root, domainPackRoot(pack));
    assert.equal(expandedAll.cases.length, 1);
    assert.equal(expandedAll.cases[0].id, longTemplate);
  }

  const expandedNamed = coverageCasesFromDomainPack({
    pack,
    templates: [longTemplate],
    queries: { [longTemplate]: 'Explicit query?' },
  });
  assert.equal(expandedNamed.ok, true);
  if (expandedNamed.ok) {
    assert.equal(expandedNamed.cases[0].proposition, 'Explicit query?');
  }

  // Tokens longer than 200 chars remain rejected.
  const tooLongPack = { ...pack, id: 'x'.repeat(201) };
  assert.equal(interpretDomainPack(tooLongPack).ok, false);
  const rejected = coverageCasesFromDomainPack({
    pack: tooLongPack,
    proposition: 'Does the agreement apply?',
  });
  assert.equal(rejected.ok, false);
});

test('coverageCasesFromDomainPack returns deterministically sorted diagnostics regardless of queries key order', () => {
  const tpl = makePlanTemplate();
  const pack = {
    format: 'ceg-domain-1',
    id: 'demo-pack',
    version: '1.0.0',
    conceptKinds: [],
    concepts: [],
    relations: [],
    rules: [],
    planTemplates: { alpha: tpl, beta: tpl },
  };

  const first = coverageCasesFromDomainPack({
    pack,
    queries: { z_unknown: 'q', a_unknown: 'q' },
  });
  const second = coverageCasesFromDomainPack({
    pack,
    queries: { a_unknown: 'q', z_unknown: 'q' },
  });

  assert.equal(first.ok, false);
  assert.equal(second.ok, false);
  assert.deepEqual(first.diagnostics, second.diagnostics);
  assert.deepEqual(
    first.diagnostics.map((item) => item.path),
    ['queries.a_unknown', 'queries.alpha', 'queries.beta', 'queries.z_unknown']
  );
});
