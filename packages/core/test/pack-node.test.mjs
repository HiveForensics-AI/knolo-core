import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildPack, query } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('Node mountPack reads platform-native file URLs with encoded filenames', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-node-pack-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, '知识 policy #1%.knolo');
  const text = 'The refund window is 30 days.';
  const bytes = await buildPack(
    [{ id: 'refund-policy', namespace: 'support', text }],
    { format: 4, graph: { enabled: false } }
  );
  await writeFile(filePath, bytes);

  const pack = await mountPack({ src: pathToFileURL(filePath).href });
  const hits = query(pack, 'refund', { topK: 1 });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].text, text);
  assert.equal(hits[0].source, 'refund-policy');
  assert.equal(hits[0].namespace, 'support');
});

test('Node mountPack rejects encoded path separators in file URLs', async () => {
  await assert.rejects(mountPack({ src: 'file:///invalid%2Fpolicy.knolo' }), {
    code: 'ERR_INVALID_FILE_URL_PATH',
  });
});
