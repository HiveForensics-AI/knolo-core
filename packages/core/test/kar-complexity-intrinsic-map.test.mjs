import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { inspectKarComplexity } from '../dist/experimental/kar/complexity.js';

function makePlan() {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 64,
      maxFrontierEvidence: 16,
      maxRequirementsPerFrontier: 8,
      maxEvidenceBindings: 32,
      maxCoverVisits: 64,
    },
    lexical: null,
  };
}

function makeCrossRealmMap(entries) {
  return vm.runInNewContext('(list) => new Map(list)')(entries);
}

function makeSession(useCrossRealmMaps = false) {
  const binding = {
    id: 'b1',
    nodeId: 'n1',
    evidenceId: 'e1',
    requirements: ['r1'],
    authority: null,
    unauthorized: null,
    validFrom: null,
    validUntil: null,
    provenance: null,
  };
  const mkMap = (entries) =>
    useCrossRealmMaps ? makeCrossRealmMap(entries) : new Map(entries);
  return {
    graph: {
      version: 1,
      knowledgeRoot: 'sha256-' + 'a'.repeat(64),
      nodes: [{ id: 'n1', label: 'Node 1' }],
      relations: [],
      bindings: [binding],
    },
    texts: mkMap([['e1', 'supporting text']]),
    nodeById: mkMap([['n1', { id: 'n1', label: 'Node 1' }]]),
    indexes: {
      relationsByFrom: mkMap([]),
      bindingsByNode: mkMap([['n1', [binding]]]),
      bindingsByEvidence: mkMap([['e1', [binding]]]),
    },
  };
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('inspectKarComplexity accepts cross-realm Map instances via intrinsic Map slots', () => {
  const sameRealm = inspectKarComplexity(makeSession(false), makePlan());
  const crossRealm = inspectKarComplexity(makeSession(true), makePlan());
  assert.equal(sameRealm.code, null);
  assert.equal(crossRealm.code, null);
  assert.equal(crossRealm.candidates, sameRealm.candidates);
  assert.equal(crossRealm.searchPool, sameRealm.searchPool);
  assert.equal(crossRealm.risk, sameRealm.risk);
});

test('inspectKarComplexity rejects prototype-stripped exotic session and plan records without instanceof Error', () => {
  const baseSession = makeSession(false);
  const basePlan = makePlan();

  const exoticSessions = [
    stripProto(new Map(), baseSession),
    stripProto(new Error('stripped'), baseSession),
    stripProto(vm.runInNewContext('new Error("cross")'), baseSession),
    Object.defineProperty({ ...baseSession }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exoticSessions) {
    const res = inspectKarComplexity(exotic, basePlan);
    assert.equal(res.code, 'KAR_GRAPH_INVALID');
    assert.equal(res.risk, 'unknown');
  }

  const exoticPlans = [
    stripProto(new Map(), basePlan),
    stripProto(new Error('stripped'), basePlan),
    stripProto(vm.runInNewContext('new Error("cross")'), basePlan),
    Object.defineProperty({ ...basePlan }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exoticPlan of exoticPlans) {
    const res = inspectKarComplexity(baseSession, exoticPlan);
    assert.equal(res.code, 'KAR_PLAN_INVALID');
    assert.equal(res.risk, 'unknown');
  }
});
