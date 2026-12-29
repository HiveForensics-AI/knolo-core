import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pinConfiguredGraphs } from '../dist/graphs.js';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function configFor(graphPath, graphBytes, maxImageBytes) {
  return {
    agentId: 'agent-a',
    maxImageBytes,
    mounts: [
      {
        id: 'mount-a',
        agents: ['agent-a'],
        kar: { graphPath, graphSha256: sha256(graphBytes) },
      },
    ],
  };
}

const service = {
  readAuthorizedMount: () => ({ image: {} }),
};

async function withGraphDir(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-agents-graph-'));
  try {
    return await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('a graph larger than maxImageBytes is rejected before it is parsed', async () => {
  await withGraphDir(async (root) => {
    const bytes = Buffer.from('{"a":1}');
    const graphPath = path.join(root, 'graph.json');
    await writeFile(graphPath, bytes);
    await assert.rejects(
      () => pinConfiguredGraphs(configFor(graphPath, bytes, 4), service),
      /exceeds maxImageBytes/u
    );
  });
});

test('a graph path that is not a regular file is rejected', async () => {
  await withGraphDir(async (root) => {
    const bytes = Buffer.from('{}');
    await assert.rejects(
      () => pinConfiguredGraphs(configFor(root, bytes, 1024), service),
      /not a regular file/u
    );
  });
});

test('invalid UTF-8 in a pinned graph is rejected', async () => {
  await withGraphDir(async (root) => {
    const bytes = Buffer.concat([
      Buffer.from('{"a":"'),
      Buffer.from([0xff]),
      Buffer.from('"}'),
    ]);
    const graphPath = path.join(root, 'graph.json');
    await writeFile(graphPath, bytes);
    await assert.rejects(
      () => pinConfiguredGraphs(configFor(graphPath, bytes, 1024), service),
      /not valid JSON/u
    );
  });
});

test('a valid pinned graph still reaches graph binding', async () => {
  await withGraphDir(async (root) => {
    const bytes = Buffer.from('{"a":1}');
    const graphPath = path.join(root, 'graph.json');
    await writeFile(graphPath, bytes);
    await assert.rejects(
      () => pinConfiguredGraphs(configFor(graphPath, bytes, 1024), service),
      /not bound to the pinned image/u
    );
  });
});
