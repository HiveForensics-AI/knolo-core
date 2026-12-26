import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pinConfiguredGraphs } from '../dist/graphs.js';

const mockService = {
  readAuthorizedMount() {
    return { image: {} };
  },
};

test('pinConfiguredGraphs rejects malformed config, service, mounts, agentId, and kar fields', async () => {
  await assert.rejects(
    () => pinConfiguredGraphs(null, mockService),
    (err) => err?.code === 'IMAGE_INVALID' && /plain object/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs(new Date(), mockService),
    (err) => err?.code === 'IMAGE_INVALID' && /plain object/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: 'bad' }, mockService),
    (err) =>
      err?.code === 'IMAGE_INVALID' &&
      /mounts must be an array/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: [] }, {}),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /readAuthorizedMount/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp\0bad', mounts: [] }, mockService),
    (err) => err?.code === 'IMAGE_INVALID' && /agentId/.test(err.message)
  );

  const sparse = new Array(1);
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: sparse }, mockService),
    (err) => err?.code === 'IMAGE_INVALID' && /sparse/.test(err.message)
  );

  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          mounts: [
            {
              id: 'm1',
              agents: ['mcp'],
              kar: { graphPath: 'bad\0path.json', graphSha256: 'a'.repeat(64) },
            },
          ],
        },
        mockService
      ),
    (err) => err?.code === 'IMAGE_INVALID' && /graphPath/.test(err.message)
  );
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          mounts: [
            {
              id: 'm1',
              agents: ['mcp'],
              kar: { graphPath: '/tmp/graph.json', graphSha256: 'not-hex' },
            },
          ],
        },
        mockService
      ),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /64 lowercase hex/.test(err.message)
  );
});

test('pinConfiguredGraphs rejects own __proto__ keys in graph JSON and duplicate KAR mount ids', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-graphs-test-'));
  try {
    const protoGraphPath = path.join(dir, 'proto.json');
    const protoJson = '{"version":1,"__proto__":{"polluted":true}}';
    writeFileSync(protoGraphPath, protoJson, 'utf8');
    const protoSha = createHash('sha256')
      .update(protoJson, 'utf8')
      .digest('hex');

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'm-proto',
                agents: ['mcp'],
                kar: { graphPath: protoGraphPath, graphSha256: protoSha },
              },
            ],
          },
          mockService
        ),
      (err) => err?.code === 'IMAGE_INVALID' && /__proto__/.test(err.message)
    );

    const nestedProtoPath = path.join(dir, 'nested-proto.json');
    const nestedJson = '{"nodes":[{"meta":{"__proto__":{"x":1}}}]}';
    writeFileSync(nestedProtoPath, nestedJson, 'utf8');
    const nestedSha = createHash('sha256')
      .update(nestedJson, 'utf8')
      .digest('hex');

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'm-nested',
                agents: ['mcp'],
                kar: { graphPath: nestedProtoPath, graphSha256: nestedSha },
              },
            ],
          },
          mockService
        ),
      (err) => err?.code === 'IMAGE_INVALID' && /__proto__/.test(err.message)
    );

    const seenReads = [];
    const trackingService = {
      readAuthorizedMount(id) {
        seenReads.push(id);
        return { image: {} };
      },
    };
    const badPath = path.join(dir, 'missing.json');
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'dup',
                agents: ['mcp'],
                kar: { graphPath: badPath, graphSha256: 'a'.repeat(64) },
              },
              {
                id: 'dup',
                agents: ['mcp'],
                kar: { graphPath: badPath, graphSha256: 'b'.repeat(64) },
              },
            ],
          },
          trackingService
        ),
      (err) =>
        err?.code === 'IMAGE_INVALID' &&
        /Duplicate KAR graph mount id/.test(err.message)
    );
    assert.equal(seenReads.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
