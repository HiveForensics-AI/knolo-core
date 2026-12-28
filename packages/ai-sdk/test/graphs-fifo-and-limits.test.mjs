import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';

function makeMockService() {
  return {
    readAuthorizedMount() {
      return { image: new Uint8Array(0) };
    },
  };
}

test('pinConfiguredGraphs rejects invalid maxImageBytes with IMAGE_INVALID instead of raw BigInt errors', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-aisdk-limits-'));
  try {
    const graphPath = path.join(dir, 'graph.json');
    writeFileSync(graphPath, '{}', 'utf8');
    for (const badMax of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(
        () =>
          pinConfiguredGraphs(
            {
              agentId: 'agent-a',
              maxImageBytes: badMax,
              mounts: [
                {
                  id: 'docs',
                  agents: ['agent-a'],
                  kar: {
                    graphPath,
                    graphSha256: '0'.repeat(64),
                  },
                },
              ],
            },
            makeMockService()
          ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'IMAGE_INVALID' &&
          /maxImageBytes/.test(error.message),
        `expected IMAGE_INVALID for maxImageBytes=${String(badMax)}`
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pinConfiguredGraphs rejects POSIX FIFOs immediately without hanging', async (t) => {
  if (process.platform === 'win32') {
    t.skip('POSIX FIFO test only applies on Unix');
    return;
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-aisdk-fifo-'));
  try {
    const fifoPath = path.join(dir, 'graph.fifo');
    execFileSync('mkfifo', [fifoPath]);
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('TIMED_OUT_OPENING_FIFO')),
        1500
      );
    });
    try {
      await assert.rejects(
        () =>
          Promise.race([
            pinConfiguredGraphs(
              {
                agentId: 'agent-a',
                maxImageBytes: 1024,
                mounts: [
                  {
                    id: 'docs',
                    agents: ['agent-a'],
                    kar: {
                      graphPath: fifoPath,
                      graphSha256: '0'.repeat(64),
                    },
                  },
                ],
              },
              makeMockService()
            ),
            timeout,
          ]),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'IMAGE_INVALID' &&
          /not a regular file/i.test(error.message)
      );
    } finally {
      clearTimeout(timer);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pinConfiguredGraphs copies small (<4096) bounded read chunks without pool corruption', async () => {
  const { createHash } = await import('node:crypto');
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-aisdk-small-'));
  try {
    const payload = JSON.stringify({ marker: 'small-chunk-copy-check', v: 1 });
    const graphPath = path.join(dir, 'small.json');
    writeFileSync(graphPath, payload, 'utf8');
    const exactSha = createHash('sha256').update(payload, 'utf8').digest('hex');
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'agent-a',
            maxImageBytes: 512,
            mounts: [
              {
                id: 'docs',
                agents: ['agent-a'],
                kar: {
                  graphPath,
                  graphSha256: exactSha,
                },
              },
            ],
          },
          makeMockService()
        ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /not bound to the pinned image/i.test(error.message)
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
