import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import {
  buildCodeImage,
  CodeImageError,
  codeImageQuery,
  createCodeMcpServer,
} from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sampleDir = path.resolve(here, '../examples/sample');

async function connectServer(server) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'code-server-test', version: '0.0.0' });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

test('code_image_expand rejects -0 for start and end while accepting 0', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-negzero-'));
  try {
    await cp(sampleDir, dir, { recursive: true });
    await buildCodeImage(dir);
    const queryResult = await codeImageQuery({
      root: dir,
      query: 'addRouteHandler',
      topK: 1,
    });
    assert.equal(queryResult.ok, true);
    const chunkId = queryResult.chunks[0].id;

    const server = createCodeMcpServer();
    const expandTool = server._registeredTools['code_image_expand'];
    assert.ok(expandTool, 'code_image_expand tool must be registered');

    const negZeroStart = expandTool.inputSchema.safeParse({
      chunkId,
      root: dir,
      start: -0,
    });
    assert.equal(negZeroStart.success, false, 'start: -0 must be rejected');

    const negZeroEnd = expandTool.inputSchema.safeParse({
      chunkId,
      root: dir,
      start: 0,
      end: -0,
    });
    assert.equal(negZeroEnd.success, false, 'end: -0 must be rejected');

    const validZero = expandTool.inputSchema.safeParse({
      chunkId,
      root: dir,
      start: 0,
      end: 16,
    });
    assert.equal(validZero.success, true, 'start: 0 and end: 16 must pass');
    assert.equal(Object.is(validZero.data.start, 0), true);

    const { client, close } = await connectServer(server);
    try {
      const okResp = await client.callTool({
        name: 'code_image_expand',
        arguments: { chunkId, root: dir, start: 0, end: 16 },
      });
      assert.notEqual(okResp.isError, true);
      const parsed = JSON.parse(okResp.content[0].text);
      assert.equal(parsed.ok, true);
    } finally {
      await close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('createCodeMcpServer tool handlers fail closed on unexpected throws and hostile errors', async () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  assert.throws(() => createCodeMcpServer(revoked.proxy), TypeError);
  assert.throws(() => createCodeMcpServer(null), TypeError);
  assert.throws(() => createCodeMcpServer([]), TypeError);
  assert.throws(() => createCodeMcpServer(new Date()), TypeError);
  assert.throws(() => createCodeMcpServer(new Map()), TypeError);

  const server = createCodeMcpServer({
    codeImageStatus: async () => {
      throw new Error('unexpected crash detail');
    },
    codeImageBuild: async () => {
      throw new CodeImageError('CODE_PIN_INVALID', 'Pin mismatch.');
    },
    codeImageQuery: async () => {
      throw revoked.proxy;
    },
    codeImageStructure: async () => {
      const cyclic = { ok: true };
      cyclic.self = cyclic;
      return cyclic;
    },
    codeImageExpand: async () => {
      throw {
        get code() {
          throw new Error('getter trap');
        },
      };
    },
  });

  const { client, close } = await connectServer(server);
  try {
    const statusRes = await client.callTool({
      name: 'code_image_status',
      arguments: {},
    });
    assert.equal(statusRes.isError, true);
    const statusBody = JSON.parse(statusRes.content[0].text);
    assert.deepEqual(statusBody, {
      ok: false,
      error: 'CODE_IMAGE_FAILED',
      message: 'The code image request failed.',
    });

    const buildRes = await client.callTool({
      name: 'code_image_build',
      arguments: {},
    });
    assert.equal(buildRes.isError, true);
    const buildBody = JSON.parse(buildRes.content[0].text);
    assert.deepEqual(buildBody, {
      ok: false,
      error: 'CODE_PIN_INVALID',
      message: 'Pin mismatch.',
    });

    const queryRes = await client.callTool({
      name: 'code_image_query',
      arguments: { query: 'test' },
    });
    assert.equal(queryRes.isError, true);
    assert.equal(
      JSON.parse(queryRes.content[0].text).error,
      'CODE_IMAGE_FAILED'
    );

    const structRes = await client.callTool({
      name: 'code_image_structure',
      arguments: { pathOrSymbol: 'routes.ts' },
    });
    assert.equal(structRes.isError, true);
    assert.equal(
      JSON.parse(structRes.content[0].text).error,
      'CODE_IMAGE_FAILED'
    );

    const expandRes = await client.callTool({
      name: 'code_image_expand',
      arguments: { chunkId: 'abc', start: 0, end: 5 },
    });
    assert.equal(expandRes.isError, true);
    assert.equal(
      JSON.parse(expandRes.content[0].text).error,
      'CODE_IMAGE_FAILED'
    );
  } finally {
    await close();
  }
});
