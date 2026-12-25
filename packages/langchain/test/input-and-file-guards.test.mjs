import assert from 'node:assert/strict';
import os from 'node:os';
import test from 'node:test';
import { KnoLoRetriever } from '../src/index.js';

test('KnoLoRetriever validates options, imagePath, queryText, and regular-file image reads', async () => {
  assert.throws(() => new KnoLoRetriever(null), TypeError);
  assert.throws(() => new KnoLoRetriever([]), TypeError);
  assert.throws(() => new KnoLoRetriever(new Date()), TypeError);
  assert.throws(() => new KnoLoRetriever({ imagePath: '   ' }), TypeError);
  assert.throws(() => new KnoLoRetriever({ imagePath: '/tmp/a\0.v5' }), TypeError);

  const dirRetriever = new KnoLoRetriever({ imagePath: os.tmpdir() });
  await assert.rejects(() => dirRetriever.getRelevantDocuments(123), TypeError);
  await assert.rejects(() => dirRetriever.getRelevantDocuments('hello'), /regular file/i);
});
