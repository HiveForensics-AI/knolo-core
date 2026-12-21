import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPack, mountPack } from '../packages/core/dist/index.js';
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
// Regression: duplicate hit IDs from multiple blocks of the same source must not inflate recall/nDCG past 1.
const multiBlockPack = await buildPack([
  { id: 'dup.md', text: 'alpha first passage about deterministic citations' },
  { id: 'dup.md', text: 'alpha second passage about deterministic citations' },
]);
const dupEval = await evaluatePack(multiBlockPack, [
  { id: 'dup-q', query: 'alpha', relevant: ['dup.md'], options: { topK: 5 } },
]);
assert.ok(dupEval.rows[0].hits.length >= 2, 'fixture should return multiple hits from dup.md');
assert.equal(dupEval.rows[0].metrics.relevantCount, 1);
assert.equal(dupEval.rows[0].metrics.recallAtK, 1);
assert.equal(dupEval.rows[0].metrics.ndcgAtK, 1);

// Regression: whitespace-only lines in JSONL query files must be ignored rather than crashing JSON.parse.
const tmpDir = await mkdtemp(path.join(tmpdir(), 'trustbench-jsonl-'));
try {
  const queryFile = path.join(tmpDir, 'queries.jsonl');
  await writeFile(queryFile, '{"id":"q1","query":"alpha"}\n   \n\t\n{"id":"q2","query":"beta"}\n', 'utf8');
  const loaded = await loadQueries(queryFile);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].id, 'q1');
  assert.equal(loaded[1].id, 'q2');
} finally {
  await rm(tmpDir, { recursive: true, force: true });
}

console.log('TrustBench conformance passed.');
