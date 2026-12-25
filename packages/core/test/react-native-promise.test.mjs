import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

// The Promise of React Native is written in JavaScript, and its `then` accepts
// every object that has a constructor. The modules read `then` while they load,
// so each test runs in a process of its own that has such a Promise.
function runInReactNative(body) {
  const script = `
    const nativeThen = Promise.prototype.then;
    Promise.prototype.then = function then(...args) {
      if (this instanceof Promise) return Reflect.apply(nativeThen, this, args);
      return new this.constructor(() => {});
    };
    const load = (path) => import(new URL(path, ${JSON.stringify(import.meta.url)}));
    const core = await load('../dist/index.js');
    const docs = [
      { id: 'a', text: 'The valve is part of the pump.' },
      { id: 'b', text: 'The seal failed.' },
    ];
    const results = await (async () => { ${body} })();
    process.stdout.write(JSON.stringify(results));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}

test('packs, images, graphs and memory work with the Promise of React Native', () => {
  const results = runInReactNative(`
    const bytes = await core.buildPack(docs, { graph: { enabled: true } });
    const pack = await core.mountPack({ src: bytes });
    const { image } = await core.migrateV4ToV5(bytes);
    const memory = core.createCortex({ actor: 'app', now: () => 1 });
    const { cortex } = core.remember(memory, { kind: 'fact', text: 'Likes tea' });
    return {
      hit: core.query(pack, 'valve', { topK: 1 })[0].source,
      edges: core.buildClaimGraph(docs, { maxEdgesPerDoc: 5 }).edges.length > 0,
      found: core.queryKnowledgeImageV5(image, 'FROM chunk SEARCH "valve"').hits.length,
      memories: core.recall(cortex, 'tea', { topK: 1 }).length,
    };
  `);
  assert.deepEqual(results, { hit: 'a', edges: true, found: 1, memories: 1 });
});

test('Cortex, KITE and KAR work with the Promise of React Native', () => {
  const results = runInReactNative(`
    const { askCortex, createCortexSession } = await load('../dist/cortex/index.js');
    const { createKiteSession, evaluateKiteSession } = await load('../dist/kite/index.js');
    const { createKarCoverage } = await load('../dist/kar/index.js');
    const { compileCegSource } = await load('../dist/kar/authoring/index.js');

    const pack = await core.buildPack(docs);
    const { image } = await core.migrateV4ToV5(pack);
    const trace = await askCortex(await createCortexSession({ image: pack }), {
      question: 'valve pump',
      mode: 'find_relevant',
    });
    const kite = createKiteSession({
      image,
      contract: {
        format: 'knolo-kite-contract-1',
        question: 'Is the valve in the pump?',
        obligations: [{ id: 'valve', kind: 'authority', term: 'valve' }],
      },
      rules: {
        format: 'knolo-kite-rules-1',
        proposition: 'valve in pump',
        support: ['valve'],
        oppose: [],
        require: [],
        conflicts: [],
        completeness: [],
      },
    });
    const page = core.createKnowledgeImageV5({
      objects: [{
        kind: 'chunk',
        bytes: new TextEncoder().encode(docs[0].text),
        meta: { source: 'page.md' },
      }],
    });
    const { sidecar } = compileCegSource({
      image: page,
      source: {
        format: 'ceg-source-1',
        concepts: { pump: { label: 'Pump' }, valve: { label: 'Valve' } },
        evidence: { page: { source: 'page.md' } },
        relations: [{ from: 'pump', type: 'requires', to: 'valve' }],
        bindings: [{ concept: 'valve', evidence: 'page', requirements: ['r'] }],
        requirements: ['r'],
      },
    });
    const none = { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] };
    const coverage = createKarCoverage({
      image: page,
      graph: sidecar,
      cases: [{
        id: 'valve',
        proposition: 'The pump needs the valve.',
        plan: {
          version: 1,
          anchor: { mode: 'supplied', witness: [{ nodeId: sidecar.graph.relations[0].from }] },
          frontierMap: { requires: 'F_S' },
          depth: 1,
          cardinalityBound: 1,
          coverageMode: 'requirements',
          requirements: { ...none, F_S: ['r'] },
          floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
          profile: 'minimum-cover',
          asOf: '2026-06-01',
          minAuthority: null,
          bounds: {
            maxAnchorNodes: 8,
            maxClosureNodes: 8,
            maxClosureEdges: 8,
            maxFrontierEvidence: 8,
            maxRequirementsPerFrontier: 8,
            maxEvidenceBindings: 8,
            maxCoverVisits: 64,
          },
          lexical: null,
        },
      }],
    });
    return {
      cortex: trace.selectedEvidence.length,
      kite: Boolean((await evaluateKiteSession(kite)).certificate),
      kar: coverage.cases.map((item) => item.status),
    };
  `);
  assert.deepEqual(results, { cortex: 1, kite: true, kar: ['SATISFIED'] });
});

test('a Promise is still not accepted as options', () => {
  const results = runInReactNative(`
    const options = Promise.resolve({});
    const message = (error) => error.message;
    return [
      await core.buildPack(docs, options).catch(message),
      await (async () => core.createCortex(options))().catch(message),
    ];
  `);
  assert.match(results[0], /must be an object/);
  assert.match(results[1], /must be a plain object/);
});
