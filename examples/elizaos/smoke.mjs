// Offline smoke test for the ElizaOS Knolo plugin. No model call.
// Builds a tiny V5 image, runs the action handler, and checks the receipt roots.
// Usage: node examples/elizaos/smoke.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';
import knoloPlugin, { knoloSearchAction } from './knolo-plugin.mjs';

const image = createKnowledgeImageV5({
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode(
        'Annual enterprise refunds are available within 30 days.'
      ),
      meta: { source: 'refunds.md' },
    },
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Shipping delays are unrelated.'),
      meta: { source: 'shipping.md' },
    },
  ],
});

assert.equal(knoloPlugin.actions.includes(knoloSearchAction), true);
assert.equal(knoloPlugin.name, 'knolo');

const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-elizaos-smoke-'));
try {
  const imagePath = path.join(tmp, 'knowledge.v5');
  await writeFile(imagePath, image.bytes);
  process.env.KNOLO_IMAGE_PATH = imagePath;

  const calls = [];
  const callback = async (payload) => {
    calls.push(payload);
  };
  const result = await knoloSearchAction.handler(
    {},
    { content: { text: 'enterprise refunds' } },
    {},
    {},
    callback
  );
  assert.equal(result.success, true);
  assert.equal(calls.length, 1);
  const summary = JSON.parse(calls[0].text);
  assert.equal(summary.stateRoot, image.stateRoot);
  assert.match(summary.resultRoot, /^sha256-[0-9a-f]{64}$/);
  assert.equal(summary.hits.length, 1);
  assert.equal(summary.hits[0].kind, 'chunk');

  // An empty query is refused without touching the image.
  const empty = await knoloSearchAction.handler(
    {},
    { content: { text: '   ' } },
    {},
    {},
    callback
  );
  assert.equal(empty.success, false);

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: 'elizaos',
        stateRoot: summary.stateRoot,
        hits: summary.hits.length,
        modelCalled: false,
      },
      null,
      2
    )
  );
} finally {
  delete process.env.KNOLO_IMAGE_PATH;
  await rm(tmp, { recursive: true, force: true });
}