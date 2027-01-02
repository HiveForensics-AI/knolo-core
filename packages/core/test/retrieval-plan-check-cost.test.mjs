import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createRetrievalPlan } from '../dist/index.js';

function planWith(blocks) {
  return {
    version: 'retrieval-v4.0',
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    scope: {},
    generate: [],
    constrain: [],
    expand: { enabled: false, graph: false },
    rescore: [],
    semantic: { enabled: true, grounded: true },
    diversify: 'stable-id-mmr-v1',
    options: { semantic: { sidecar: { version: 1, blocks } } },
  };
}

test('a retrieval plan does not probe every sidecar block for each built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const blocks = Array.from({ length: 50 }, (_, blockId) => ({
    blockId,
    vector: [0.5, 1],
  }));
  const url = new URL('../dist/index.js', import.meta.url).href;
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { createRetrievalPlan } = await import(${JSON.stringify(url)});
    ${planWith}
    const input = planWith(${JSON.stringify(blocks)});
    probes = 0;
    const plan = createRetrievalPlan(input);
    const { blocks } = plan.options.semantic.sidecar;
    console.log(JSON.stringify({ blocks, probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { blocks, probes: 0 });
});

test('a retrieval plan rejects an object that hides a built-in one', () => {
  for (const builtIn of [
    new Map(),
    new Date(0),
    new Uint8Array(1),
    Promise.resolve(),
    Object(Symbol('a')),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const name = builtIn.constructor.name;
    const block = Object.assign(builtIn, { blockId: 0, vector: [1] });
    Object.setPrototypeOf(block, Object.prototype);
    assert.throws(
      () => createRetrievalPlan(planWith([block])),
      { name: 'TypeError', message: /non-plain object/ },
      name
    );
  }
});
