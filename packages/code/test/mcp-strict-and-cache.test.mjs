import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as code from '../dist/index.js';

test('mcp server rejects unknown extra properties via strict tool schemas', async (t) => {
  const [{ Client }, { InMemoryTransport }] = await Promise.all([
    import('@modelcontextprotocol/client'),
    import('@modelcontextprotocol/server'),
  ]);
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-code-mcp-strict-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    path.join(dir, 'ping.ts'),
    'export function ping() { return 1; }\n',
    'utf8'
  );
  const server = code.createCodeMcpServer();
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-strict-client', version: '1.0.0' });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  try {
    const res = await client.callTool({
      name: 'code_image_status',
      arguments: { root: dir, unexpected: true },
    });
    assert.equal(res.isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});
