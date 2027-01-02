import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex checks blocks without one error per built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const url = new URL('../dist/indexer.js', import.meta.url).href;
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { buildIndex } = await import(${JSON.stringify(url)});
    const blocks = Array.from({ length: 50 }, (_, id) => ({
      id,
      text: 'passage ' + id,
    }));
    probes = 0;
    const { lexicon } = buildIndex(blocks);
    console.log(JSON.stringify({ terms: lexicon.length, probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { terms: 51, probes: 0 });
});

test('buildIndex still rejects a built-in whose prototype was replaced', () => {
  for (const builtIn of [
    new Map(),
    new Set(),
    new Date(0),
    Promise.resolve(),
    /a/,
    new ArrayBuffer(8),
    new Uint8Array(2),
    new DataView(new ArrayBuffer(8)),
    Object(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    new Error('x'),
  ]) {
    const name = builtIn.constructor.name;
    const block = Object.assign(builtIn, { id: 0, text: 'alpha beta' });
    Object.setPrototypeOf(block, Object.prototype);
    assert.throws(
      () => buildIndex([block]),
      /Each block must be an object/,
      name
    );
  }
});
