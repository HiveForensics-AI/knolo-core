import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildPack } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('Node mountPack reads the same pack through file URLs and native paths', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-node-fileurl-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'file url policy.knolo');
  const bytes = await buildPack(
    [{ id: 'policy', namespace: 'support', text: 'The window is 30 days.' }],
    { format: 4, graph: { enabled: false } }
  );
  await writeFile(filePath, bytes);
  const expected = await mountPack({ src: bytes });

  const { href, pathname } = pathToFileURL(filePath);
  const variants = [
    ['uppercase scheme', href.replace(/^file:/, 'FILE:')],
    ['single slash', `file:${pathname}`],
    ['mixed-case scheme with localhost', `FiLe://localhost${pathname}`],
    ['localhost', `file://localhost${pathname}`],
    ['native path', filePath],
  ];
  for (const [name, src] of variants) {
    await t.test(name, async () => {
      const pack = await mountPack({ src });
      assert.deepEqual(pack.blocks, expected.blocks);
    });
  }
});
