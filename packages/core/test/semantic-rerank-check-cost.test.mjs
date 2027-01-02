import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { rerankCandidates } from '../dist/semantic/rerank.js';

test('a semantic query checks sidecar blocks without one error per built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const url = new URL('../dist/index.js', import.meta.url).href;
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { has } = WeakMap.prototype;
    let probes = 0;
    WeakMap.prototype.has = function (key) {
      probes += 1;
      return Reflect.apply(has, this, [key]);
    };
    const { buildPack, createPackFingerprint, mountPack, query } =
      await import(${JSON.stringify(url)});
    const docs = Array.from({ length: 50 }, (_, i) => ({
      id: 'd' + i,
      text: 'Refund rule number ' + i + '.',
    }));
    const pack = await mountPack({ src: await buildPack(docs) });
    const sidecar = {
      version: 1,
      packFingerprint: createPackFingerprint(pack),
      modelId: 'm',
      dimension: 2,
      metric: 'cosine',
      createdAt: '2026-12-24T00:00:00.000Z',
      blocks: docs.map((_, blockId) => ({
        blockId,
        vector: blockId === 7 ? [1, 0] : [0, 1],
      })),
    };
    probes = 0;
    const hits = query(pack, 'refund rule', {
      topK: 3,
      semantic: {
        enabled: true,
        force: true,
        mode: 'rerank',
        topN: 50,
        blend: { enabled: false },
        queryEmbedding: Float32Array.of(1, 0),
        sidecar,
      },
    });
    console.log(JSON.stringify({ first: hits[0].blockId, probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { first, probes } = JSON.parse(child.stdout);
  assert.equal(first, 7);
  // The options are probed a few times per query, the 50 blocks are not.
  assert.ok(probes < 10, `${probes} probes for 50 blocks`);
});

test('a candidate or sidecar block that hides a built-in object is rejected', () => {
  const rerank = (candidate, block) =>
    rerankCandidates({
      lexical: [candidate],
      sidecar: { blocks: [block] },
      queryEmbedding: Float32Array.of(1, 0),
      topN: 1,
      blend: { enabled: true, wLex: 0.5, wSem: 0.5 },
    });
  const candidate = { blockId: 0, score: 1 };
  const block = { blockId: 0, vector: [1, 0] };
  assert.equal(rerank(candidate, block).reranked.length, 1);

  for (const create of [
    () => new Map(),
    () => new Set(),
    () => new Date(0),
    () => Promise.resolve(),
    () => /a/,
    () => new ArrayBuffer(8),
    () => Object(1),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => new Error('x'),
  ]) {
    const name = create().constructor.name;
    const hide = (fields) =>
      Object.setPrototypeOf(Object.assign(create(), fields), Object.prototype);
    assert.throws(
      () => rerank(hide(candidate), block),
      /lexical entries must be plain objects/,
      name
    );
    assert.throws(
      () => rerank(candidate, hide(block)),
      /sidecar blocks must be plain objects/,
      name
    );
  }
});
