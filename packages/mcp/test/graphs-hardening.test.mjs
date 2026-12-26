import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';

test('pinConfiguredGraphs rejects directories and oversized KAR graph files', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-graphs-'));
  try {
    const fakeService = {
      readAuthorizedMount: () => ({ image: new Uint8Array() }),
    };

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'a1',
            maxImageBytes: 64,
            mounts: [
              {
                id: 'm1',
                agents: ['a1'],
                kar: { graphPath: dir, graphSha256: 'a'.repeat(64) },
              },
            ],
          },
          fakeService
        ),
      (err) =>
        err instanceof KnoloPluginError && /regular file/.test(err.message)
    );

    const bigFile = path.join(dir, 'big.json');
    const payload = Buffer.alloc(128, 0x20);
    writeFileSync(bigFile, payload);
    const sha = createHash('sha256').update(payload).digest('hex');

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'a1',
            maxImageBytes: 64,
            mounts: [
              {
                id: 'm1',
                agents: ['a1'],
                kar: { graphPath: bigFile, graphSha256: sha },
              },
            ],
          },
          fakeService
        ),
      (err) =>
        err instanceof KnoloPluginError && /maxImageBytes/.test(err.message)
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
