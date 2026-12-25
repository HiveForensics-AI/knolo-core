import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
} from '../dist/index.js';

const imageWith = (count, meta = {}) =>
  createKnowledgeImageV5({
    objects: Array.from({ length: count }, (_, i) => ({
      kind: 'source',
      bytes: new TextEncoder().encode(`object ${i}`),
      meta: { owner: 'ops', nested: { list: [{ i }] }, ...meta },
    })),
  });

test('the number of throwing probes does not grow with the image', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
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
    const {
      createKnowledgeImageV5,
      inspectKnowledgeRuntimeV5,
      verifyKnowledgeRuntimeDiagnosticsV5,
    } = await import(${JSON.stringify(url)});
    const imageWith = ${imageWith};
    const results = [20, 2].map((count) => {
      const input = { image: imageWith(count) };
      probes = 0;
      const report = inspectKnowledgeRuntimeV5(input);
      verifyKnowledgeRuntimeDiagnosticsV5(input, report);
      return { objects: report.image.objectCount, probes };
    });
    console.log(JSON.stringify(results));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const [large, small] = JSON.parse(child.stdout);
  assert.deepEqual([large.objects, small.objects], [20, 2]);
  assert.equal(large.probes, small.probes);
});

test('an image that hides a built-in object is still rejected', () => {
  const image = imageWith(1);
  for (const builtIn of [
    new Map(),
    new Set(),
    new Date(0),
    Promise.resolve(),
    /a/,
    new ArrayBuffer(8),
    Object(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    new Error('x'),
  ]) {
    const name = builtIn.constructor.name;
    const commit = Object.setPrototypeOf(
      Object.assign(builtIn, image.commit),
      Object.prototype
    );
    assert.throws(
      () => inspectKnowledgeRuntimeV5({ image: { ...image, commit } }),
      /Malformed V5 runtime diagnostics image/,
      name
    );
  }
});
