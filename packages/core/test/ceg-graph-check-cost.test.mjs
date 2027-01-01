import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  diffCegGraphs,
  importClaimGraph,
  importJsonGraph,
  inspectCegQuality,
  lintCegSource,
} from '../dist/experimental/kar/authoring/index.js';
import { runOntologyProducer } from '../dist/experimental/kar/authoring/ontology.js';
import { selectCover } from '../dist/experimental/kar/cover.js';
import { FRONTIERS } from '../dist/experimental/kar/types.js';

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

function perFrontier(value) {
  return Object.fromEntries(FRONTIERS.map((frontier) => [frontier, value]));
}

function sourceWith(size, type = 'permits') {
  const names = Array.from({ length: size }, (_, i) => `c${i}`);
  return {
    format: 'ceg-source-1',
    concepts: Object.fromEntries(names.map((name) => [name, { label: name }])),
    evidence: { doc: { source: 'doc.md' } },
    relations: names.slice(1).map((to, i) => ({ from: names[i], type, to })),
    bindings: names.map((concept) => ({
      concept,
      evidence: 'doc',
      requirements: ['r'],
    })),
    requirements: ['r'],
  };
}

function graphWith(size, type) {
  const compiled = compileCegSource({
    image: image.bytes,
    source: sourceWith(size, type),
  });
  assert.equal(compiled.ok, true);
  return structuredClone(compiled.sidecar);
}

const plan = {
  coverageMode: 'requirements',
  requirements: { ...perFrontier([]), F_S: ['r'] },
  floors: perFrontier('0'),
  profile: 'minimum-cover',
  cardinalityBound: 2,
  bounds: { maxCoverVisits: 64 },
};
const admission = {
  evidenceId: 'e',
  frontier: 'F_S',
  applicable: true,
  requirements: ['r'],
};
const texts = new Map([['e', 'Alpha evidence']]);

const errorsOf = (diagnostics) =>
  diagnostics.filter((item) => item.severity === 'error').length;

test('lint, diff, quality, and cover do not probe every item for each built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const moduleUrl = (file) =>
    JSON.stringify(new URL(file, import.meta.url).href);
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    import assert from 'node:assert/strict';

    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { compileCegSource, diffCegGraphs, inspectCegQuality, lintCegSource } =
      await import(${moduleUrl('../dist/experimental/kar/authoring/index.js')});
    const { selectCover } =
      await import(${moduleUrl('../dist/experimental/kar/cover.js')});

    const image = { bytes: new Uint8Array([${image.bytes}]) };
    const plan = ${JSON.stringify(plan)};
    const admission = ${JSON.stringify(admission)};
    const texts = new Map(${JSON.stringify([...texts])});
    const errorsOf = ${errorsOf};
    ${sourceWith}
    ${graphWith}
    const source = sourceWith(20);
    const before = graphWith(20);
    const after = graphWith(20, 'requires');
    const calls = {
      lintCegSource: () => assert.equal(errorsOf(lintCegSource(source)), 0),
      diffCegGraphs: () => assert.equal(diffCegGraphs(before, after).ok, true),
      inspectCegQuality: () => assert.equal(inspectCegQuality(before).ok, true),
      selectCover: () => assert.ok(selectCover(plan, [admission], texts)),
    };
    const counts = {};
    for (const [name, run] of Object.entries(calls)) {
      probes = 0;
      run();
      counts[name] = probes;
    }
    console.log(JSON.stringify(counts));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    lintCegSource: 0,
    diffCegGraphs: 0,
    inspectCegQuality: 0,
    selectCover: 0,
  });
});

test('graph tools and imports reject an item that hides a built-in object', () => {
  const graph = graphWith(2);
  const relation = sourceWith(2).relations[0];
  const row = { id: 'c0' };
  const path = { path: 'nodes', name: 'id' };
  // Each entry returns true when the call accepts the item.
  const accepted = (run) => {
    try {
      run();
      return true;
    } catch (error) {
      assert.ok(error instanceof TypeError);
      return false;
    }
  };
  const calls = {
    lintCegSource: [
      relation,
      (item) =>
        errorsOf(lintCegSource({ ...sourceWith(2), relations: [item] })) === 0,
    ],
    diffCegGraphs: [
      graph.graph,
      (item) => diffCegGraphs(graph, { ...graph, graph: item }).ok,
    ],
    inspectCegQuality: [
      graph.graph,
      (item) => inspectCegQuality({ ...graph, graph: item }).ok,
    ],
    selectCover: [
      admission,
      (item) => accepted(() => selectCover(plan, [item], texts)),
    ],
    importJsonGraph: [
      row,
      (item) =>
        importJsonGraph(
          { nodes: [item] },
          { format: 'ceg-import-map-1', concepts: path }
        ).ok,
    ],
    importClaimGraph: [
      row,
      (item) => importClaimGraph({ version: 1, nodes: [item], edges: [] }).ok,
    ],
    runOntologyProducer: [
      row,
      (item) =>
        runOntologyProducer({
          ontology: { nodes: [item] },
          mapping: { format: 'ceg-ontology-map-1', concepts: path },
        }).ok,
    ],
  };
  for (const [name, [valid, accepts]] of Object.entries(calls)) {
    assert.equal(accepts({ ...valid }), true, name);
    for (const builtIn of [
      new Map(),
      Promise.resolve(),
      Object(Symbol('a')),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
    ]) {
      const label = `${name}: ${builtIn.constructor.name}`;
      const item = Object.assign(builtIn, valid);
      Object.setPrototypeOf(item, Object.prototype);
      assert.equal(accepts(item), false, label);
    }
  }
});
