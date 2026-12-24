import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClaimGraph,
  buildPack,
  createKnowledgeImageV5,
} from '../dist/index.js';
import { anchorRoot } from '../dist/experimental/kar/anchor.js';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
} from '../dist/experimental/kar/authoring/catalog.js';
import { cegBindingId } from '../dist/experimental/kar/authoring/ids.js';
import { interpretCegSource } from '../dist/experimental/kar/authoring/model.js';
import { frontierRoot } from '../dist/experimental/kar/closure.js';
import { prepareGraph, prepareImage } from '../dist/experimental/kar/graph.js';
import {
  createKarProjectionSession,
  evaluateKar,
} from '../dist/experimental/kar/session.js';
import { FRONTIERS, PROFILES } from '../dist/experimental/kar/types.js';
import { validatePlan } from '../dist/experimental/kar/plan.js';
import { validateKarSidecar } from '../dist/experimental/kar/validate.js';
import { verifyKar } from '../dist/experimental/kar/verify.js';
import { createKnowledgeQueryIndexV5 } from '../dist/knowledge_query_index_v5.js';

const doc = { id: 'a', text: 'Alpha is beta.' };
const image = createKnowledgeImageV5({
  actor: 'test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Alpha evidence'),
      meta: { source: 'doc.md' },
    },
  ],
});
const { catalog } = openEvidenceCatalog(image.bytes);
const perFrontier = (value) =>
  Object.fromEntries(FRONTIERS.map((frontier) => [frontier, value]));
const plan = {
  version: 1,
  anchor: { mode: 'recompute', procedure: 'member-id-v1' },
  frontierMap: {},
  depth: 2,
  cardinalityBound: 4,
  coverageMode: 'requirements',
  requirements: perFrontier([]),
  floors: perFrontier('0'),
  profile: PROFILES[0],
  asOf: '2026-12-21',
  minAuthority: null,
  bounds: {
    maxAnchorNodes: 10,
    maxClosureNodes: 10,
    maxClosureEdges: 10,
    maxFrontierEvidence: 10,
    maxRequirementsPerFrontier: 10,
    maxEvidenceBindings: 10,
    maxCoverVisits: 10,
  },
  lexical: null,
};
const projection = {
  version: 1,
  evidence: [{ id: 'a', text: 'Alpha evidence' }],
};
const graph = {
  version: 1,
  knowledgeRoot: prepareImage(projection).knowledgeRoot,
  provenance: { producer: 'test' },
  nodes: [{ id: 'n' }],
  relations: [],
  bindings: [],
};
const session = createKarProjectionSession({ image: projection, graph });
const callers = {
  'buildPack document': [doc, (value) => buildPack([value])],
  'buildClaimGraph document': [doc, (value) => buildClaimGraph([value])],
  anchorRoot: [{}, anchorRoot],
  cegBindingId: [{}, cegBindingId],
  createKnowledgeQueryIndexV5: [{ ...image }, createKnowledgeQueryIndexV5],
  evaluateKar: [
    { proposition: 'Alpha?', plan },
    (value) => evaluateKar(session, value),
  ],
  'evaluateKar plan': [
    plan,
    (value) => evaluateKar(session, { proposition: 'Alpha?', plan: value }),
  ],
  frontierRoot: [perFrontier([]), frontierRoot],
  interpretCegSource: [{}, (value) => interpretCegSource(value, {})],
  prepareGraph: [graph, prepareGraph],
  'prepareGraph node': [
    { id: 'n' },
    (value) => prepareGraph({ ...graph, nodes: [value] }),
  ],
  prepareImage: [projection, prepareImage],
  resolveEvidenceSelector: [
    { source: 'doc.md' },
    (value) => resolveEvidenceSelector(value, catalog, 'evidence.a'),
  ],
  validateKarSidecar: [{}, validateKarSidecar],
  validatePlan: [plan, validatePlan],
  verifyKar: [{}, verifyKar],
};

async function outcome(run, fields, builtIn) {
  const value = Object.setPrototypeOf(Object.assign(builtIn, fields), null);
  try {
    return { result: await run(value) };
  } catch (error) {
    return { error: error.message };
  }
}

test('pack and KAR inputs treat WeakRef and FinalizationRegistry like the other built-ins', async (t) => {
  for (const [name, [fields, run]] of Object.entries(callers)) {
    await t.test(name, async () => {
      const rejected = await outcome(run, fields, new Map());
      assert.notDeepEqual(rejected, await outcome(run, fields, {}));
      for (const builtIn of [
        new WeakRef({}),
        new FinalizationRegistry(() => {}),
      ]) {
        const kind = builtIn.constructor.name;
        assert.deepEqual(await outcome(run, fields, builtIn), rejected, kind);
      }
    });
  }
});
