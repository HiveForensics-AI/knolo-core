import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pinConfiguredGraphs } from '../dist/graphs.js';

test('pinConfiguredGraphs rejects directories and files exceeding maxImageBytes with bounded non-blocking reads', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-graphs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fakeService = {
    readAuthorizedMount() {
      return { image: new Uint8Array() };
    },
  };
  const subdir = path.join(dir, 'graph-dir');
  await mkdir(subdir);
  const hash = 'a'.repeat(64);
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          auditDir: dir,
          maxImageBytes: 64,
          mounts: [
            {
              id: 'docs',
              path: path.join(dir, 'docs.v5'),
              sha256: hash,
              stateRoot: `sha256-${hash}`,
              policyPath: path.join(dir, 'policy.json'),
              agents: ['mcp'],
              principal: 'reader',
              kar: { graphPath: subdir, graphSha256: hash },
            },
          ],
        },
        fakeService
      ),
    /not a regular file/
  );

  const bigGraph = path.join(dir, 'big.json');
  await writeFile(bigGraph, Buffer.alloc(128, 0x20));
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          auditDir: dir,
          maxImageBytes: 64,
          mounts: [
            {
              id: 'docs',
              path: path.join(dir, 'docs.v5'),
              sha256: hash,
              stateRoot: `sha256-${hash}`,
              policyPath: path.join(dir, 'policy.json'),
              agents: ['mcp'],
              principal: 'reader',
              kar: { graphPath: bigGraph, graphSha256: hash },
            },
          ],
        },
        fakeService
      ),
    /exceeds maxImageBytes/
  );
});
