import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';

function stubService() {
  return {
    readAuthorizedMount() {
      return { image: {} };
    },
  };
}

test('pinConfiguredGraphs rejects invalid config, revoked Proxy, maxImageBytes, agentId, and graphPath fail-closed', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(
    () => pinConfiguredGraphs(null, stubService()),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  await assert.rejects(
    () => pinConfiguredGraphs(revoked, stubService()),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        { agentId: 'mcp', maxImageBytes: 1024, mounts: revoked },
        stubService()
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  for (const badMax of [NaN, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1024']) {
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            maxImageBytes: badMax,
            mounts: [],
          },
          stubService()
        ),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: '   ',
          maxImageBytes: 1024,
          mounts: [],
        },
        stubService()
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  for (const badPath of ['', '   ', '/tmp/a\0b.json', 42]) {
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            maxImageBytes: 1024,
            mounts: [
              {
                id: 'm1',
                agents: ['mcp'],
                kar: {
                  graphPath: badPath,
                  graphSha256: 'a'.repeat(64),
                },
              },
            ],
          },
          stubService()
        ),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }
});

test('pinConfiguredGraphs rejects oversized files via bounded read and does not hang on a POSIX FIFO', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-graphs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const bigFile = path.join(dir, 'big.json');
  await writeFile(bigFile, 'x'.repeat(2048));
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          maxImageBytes: 128,
          mounts: [
            {
              id: 'm1',
              agents: ['mcp'],
              kar: {
                graphPath: bigFile,
                graphSha256: 'a'.repeat(64),
              },
            },
          ],
        },
        stubService()
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /maxImageBytes/.test(err.message)
  );

  if (process.platform !== 'win32') {
    const fifoPath = path.join(dir, 'graph.fifo');
    execFileSync('mkfifo', [fifoPath]);
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            maxImageBytes: 1024,
            mounts: [
              {
                id: 'm1',
                agents: ['mcp'],
                kar: {
                  graphPath: fifoPath,
                  graphSha256: 'a'.repeat(64),
                },
              },
            ],
          },
          stubService()
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /not a regular file/.test(err.message)
    );
  }
});
