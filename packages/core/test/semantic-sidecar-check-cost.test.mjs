import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createPackFingerprint, serializeSidecar } from '../dist/index.js';

const pack = { meta: { version: 4 }, docIds: ['a'], blocks: ['alpha'] };
const sidecarWith = (blocks) => ({
  version: 1,
  packFingerprint: createPackFingerprint(pack),
  modelId: 'm',
  dimension: 2,
  metric: 'cosine',
  createdAt: '2026-12-24T00:00:00.000Z',
  blocks,
});

test('sidecar blocks are checked without one error per built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const sidecar = sidecarWith(
    Array.from({ length: 50 }, (_, blockId) => ({
      blockId,
      vector: [0.6, 0.8],
    }))
  );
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
    const { parseSidecar, serializeSidecar, validateSidecarForPack } =
      await import(${JSON.stringify(url)});
    const { pack, sidecar } = ${JSON.stringify({ pack, sidecar })};
    probes = 0;
    const parsed = parseSidecar(serializeSidecar(sidecar));
    validateSidecarForPack({ sidecar, pack, modelId: 'm' });
    console.log(JSON.stringify({ parsed, probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { parsed: sidecar, probes: 0 });
});

test('a sidecar block that hides a built-in object is still rejected', () => {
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
    const block = Object.assign(builtIn, { blockId: 0, vector: [0.6, 0.8] });
    Object.setPrototypeOf(block, Object.prototype);
    assert.throws(
      () => serializeSidecar(sidecarWith([block])),
      /each block entry must be a plain object/,
      name
    );
  }
});
