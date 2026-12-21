import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPack, mountPack, query } from '../dist/index.js';
import {
  corpus,
  parseOutputPath,
  queryTermForCorpus,
} from '../scripts/benchmark-vqf-postings.mjs';

test('queryTermForCorpus selects a term that produces real hits on every benchmark corpus including enterprise', async () => {
  for (const name of [
    'low-redundancy',
    'enterprise',
    'repetitive',
    'repository',
  ]) {
    const documents = corpus(name, 8, 20260916);
    const term = queryTermForCorpus(name, documents);
    const pack = await mountPack({ src: await buildPack(documents) });
    const hits = query(pack, term, {
      topK: 5,
      queryExpansion: { enabled: false },
    });
    assert.ok(
      hits.length > 0,
      `expected non-empty query hits for corpus ${name} with term ${term}`
    );
  }
});

test('parseOutputPath rejects flag-like and blank output targets', () => {
  assert.throws(
    () => parseOutputPath(['node', 'script.mjs', '--output', '--help']),
    /Usage:/
  );
  assert.throws(
    () => parseOutputPath(['node', 'script.mjs', '--output', '   ']),
    /Usage:/
  );
  assert.ok(
    parseOutputPath([
      'node',
      'script.mjs',
      '--output',
      'out/report.json',
    ]).endsWith('report.json')
  );
});
