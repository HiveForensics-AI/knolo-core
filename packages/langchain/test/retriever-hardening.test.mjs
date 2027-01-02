import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoLoRetriever } from '../src/index.js';

test('KnoLoRetriever validates options, topK (-0), query type, and regular-file imagePath', async (t) => {
  assert.throws(() => new KnoLoRetriever(null), TypeError);
  assert.throws(() => new KnoLoRetriever([]), TypeError);
  assert.throws(() => new KnoLoRetriever({ topK: -0 }), RangeError);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lc-hardening-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const imgDir = path.join(dir, 'not-a-file');
  await mkdir(imgDir);

  const r = new KnoLoRetriever({ imagePath: imgDir });
  await assert.rejects(() => r.getRelevantDocuments(123), TypeError);
  await assert.rejects(() => r.getRelevantDocuments('hello'), /regular file/);

  const rNul = new KnoLoRetriever({ imagePath: path.join(dir, 'a\0b.v5') });
  await assert.rejects(() => rNul.getRelevantDocuments('hello'), /NUL bytes/);
});
