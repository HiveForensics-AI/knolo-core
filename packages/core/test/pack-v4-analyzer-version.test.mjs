import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  analyzerProfileDigest,
  buildPack,
  mountPack,
  resolveAnalyzerProfile,
} from '../dist/index.js';
import { inspectPackV4 } from '../dist/pack.v4.js';

const docs = (count) =>
  Array.from({ length: count }, (_, i) => ({
    id: `doc-${i}`,
    text: `Refund note ${i}.`,
  }));

test('building a V4 pack digests the analyzer profile a fixed number of times', () => {
  const url = new URL('../dist/index.js', import.meta.url).href;
  // The profile is encoded once for every digest, so count that. The wrap needs
  // a child process: this one keeps its built-ins.
  const script = `
    const { encode } = TextEncoder.prototype;
    let digests = 0;
    TextEncoder.prototype.encode = function (text) {
      if (typeof text === 'string' && /^[{][^{]*"exactToken"/.test(text)) {
        digests += 1;
      }
      return Reflect.apply(encode, this, [text]);
    };
    const { buildPack } = await import(${JSON.stringify(url)});
    const docs = ${docs};
    await buildPack(docs(2));
    const forTwo = digests;
    digests = 0;
    await buildPack(docs(60));
    console.log(JSON.stringify({ forTwo, forSixty: digests }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { forTwo, forSixty } = JSON.parse(child.stdout);
  assert.ok(forTwo > 0, 'the profile digest is no longer visible to this test');
  assert.equal(forSixty, forTwo);
});

test('every source of a V4 pack still names the analyzer and its digest', async () => {
  for (const id of [
    'knolo-analyzer/en-technical-v1',
    'knolo-analyzer/multilingual-general-v1',
  ]) {
    const bytes = await buildPack(docs(3), { analyzer: id });
    const { manifest } = inspectPackV4(bytes.buffer);
    const digest = analyzerProfileDigest(resolveAnalyzerProfile(id));
    assert.deepEqual(
      manifest.sources.map((source) => source.analyzerVersion),
      Array(3).fill(`${id}@${digest}`)
    );
    assert.equal((await mountPack({ src: bytes })).blocks.length, 3);
  }
});
