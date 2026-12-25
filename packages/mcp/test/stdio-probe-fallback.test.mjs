import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { openKnoloMcp } from '../dist/index.js';

const bin = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.url));
const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
};

async function withProbed(cfg, fn) {
  const child = spawn(process.execPath, [bin, '--config', cfg]);
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (c) => (err += c));
  const rl = createInterface({ input: child.stdout });
  const lines = rl[Symbol.asyncIterator]();
  const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  const rpc = async (id, method, params) => {
    send({ jsonrpc: '2.0', id, method, params });
    for (;;) {
      const { value, done } = await lines.next();
      if (done) throw new Error(`stdio closed before id ${id}: ${err}`);
      const msg = value.startsWith('{') ? JSON.parse(value) : null;
      if (msg?.id === id) return msg;
    }
  };
  try {
    const p = await rpc(1, 'server/discover', { _meta: META });
    assert.ok(Array.isArray(p.result?.supportedVersions), err);
    const res = await fn({ send, rpc });
    assert.equal(res.error, undefined, JSON.stringify(res));
    assert.equal(res.result.structuredContent.mounts[0].imageId, 'policy');
  } finally {
    rl.close();
    child.stdin.end();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  }
}

test('knolo-mcp serves legacy fallback and modern commit after probe', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-probe-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const at = (n) => path.join(root, n);
  await mkdir(at('audit'), { mode: 0o700 });
  const principal = 'mcp:reader';
  const rule = { effect: 'allow', action: 'query', principal, kind: 'chunk' };
  const policy = { version: 1, default: 'deny', rules: [rule] };
  const objects = [{ kind: 'chunk', bytes: Buffer.from('x'), meta: {} }];
  const img = createKnowledgeImageV5({ policy, objects });
  const sha256 = createHash('sha256').update(img.bytes).digest('hex');
  const mount = {
    id: 'policy',
    path: at('s.v5'),
    sha256,
    stateRoot: img.stateRoot,
    policyPath: at('p.json'),
    agents: ['mcp'],
    principal,
  };
  const cfg = { agentId: 'mcp', auditDir: at('audit'), mounts: [mount] };
  await writeFile(at('s.v5'), img.bytes);
  await writeFile(at('p.json'), JSON.stringify(policy));
  await writeFile(at('c.json'), JSON.stringify(cfg));
  const opened = await openKnoloMcp(at('c.json'));
  assert.notEqual(opened.createServer(), opened.createServer());
  assert.equal(opened.server, opened.server);
  await withProbed(at('c.json'), async ({ send, rpc }) => {
    const init = await rpc(2, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 't', version: '1' },
    });
    assert.equal(init.result?.protocolVersion, '2025-06-18');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return rpc(3, 'tools/call', { name: 'knolo_status', arguments: {} });
  });
  await withProbed(at('c.json'), ({ rpc }) =>
    rpc(2, 'tools/call', { _meta: META, name: 'knolo_status', arguments: {} })
  );
});
