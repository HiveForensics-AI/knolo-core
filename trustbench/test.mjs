import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountPack } from '../packages/core/dist/index.js';
import { evaluatePack, loadQueries } from './evaluator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expected = JSON.parse(await readFile(path.join(root, 'conformance/expected/retrieval-v4.0.json'), 'utf8'));
const actual = await evaluatePack(await readFile(path.join(root, 'conformance/packs/verified-v4.knolo')), await loadQueries(path.join(root, 'conformance/queries/retrieval.jsonl')));
const expectedContract = { ...expected }; delete expectedContract.runtime;
assert.deepEqual(actual, expectedContract, 'conformance output changed; regenerate expected output intentionally');

const profileCases = [
  ['minimal-v1.knolo', 1],
  ['standard-v3.knolo', 3],
  ['verified-v4.knolo', 4],
];
for (const [name, version] of profileCases) {
  const pack = await mountPack({ src: await readFile(path.join(root, 'conformance/packs', name)) });
  assert.equal(pack.meta.version, version, `${name} must mount as v${version}`);
  assert.ok(pack.blocks.length > 0, `${name} must contain at least one block`);
}

for (const name of ['truncated.knolo', 'section-digest.knolo']) {
  await assert.rejects(async () => mountPack({ src: await readFile(path.join(root, 'conformance/packs/corrupted', name)) }), /invalid|mismatch|truncated/i, `${name} must fail closed`);
}
console.log('TrustBench conformance passed.');

const { buildPack } = await import('../packages/core/dist/index.js');
const edgePack = await buildPack([
  { id: 'guide.md', namespace: 'docs', heading: 'Part 1', text: 'alpha zeta section one' },
  { id: 'guide.md', namespace: 'docs', heading: 'Part 2', text: 'alpha theta chapter two' },
]);
const edgeReport = await evaluatePack(edgePack, [
  { id: 'q-miss', query: 'nonexistentterm', relevant: ['guide.md'] },
  { id: 'q-multi', query: 'alpha', relevant: ['guide.md'] },
  { id: 'q-abstain-ok', query: 'nonexistentterm', relevant: [] },
]);
assert.equal(edgeReport.rows[0].metrics.ndcgAtK, 0);
assert.equal(edgeReport.rows[1].metrics.recallAtK, 1);
assert.equal(edgeReport.rows[1].metrics.ndcgAtK, 1);
assert.equal(edgeReport.rows[1].metrics.relevantCount, 1);
assert.equal(edgeReport.aggregate.abstentionCount, 2);
assert.equal(edgeReport.aggregate.abstentionPrecision, 0.5);
