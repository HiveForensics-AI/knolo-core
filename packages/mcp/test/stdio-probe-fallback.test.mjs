import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
    await fn({ send, rpc });
  } finally {
    rl.close();
    child.stdin.end();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  }
}

async function fixture(t, sessionId) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-probe-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const at = (n) => path.join(root, n);
  await mkdir(at('audit'), { mode: 0o700 });
  const principal = 'mcp:reader';
  const rule = { effect: 'allow', action: 'query', principal, kind: 'chunk' };
  const policy = { version: 1, default: 'deny', rules: [rule] };
  const objects = [{ kind: 'chunk', bytes: Buffer.from('rainfall'), meta: {} }];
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
  const cfg = {
    agentId: 'mcp',
    sessionId,
    auditDir: at('audit'),
    mounts: [mount],
  };
  await writeFile(at('s.v5'), img.bytes);
  await writeFile(at('p.json'), JSON.stringify(policy));
  await writeFile(at('c.json'), JSON.stringify(cfg));
  return at;
}

async function searchCaller(rpc, at, id, meta) {
  const res = await rpc(id, 'tools/call', {
    _meta: meta,
    name: 'knolo_search',
    arguments: { query: 'rainfall' },
  });
  assert.equal(res.error, undefined, JSON.stringify(res));
  assert.notEqual(res.result.isError, true, JSON.stringify(res.result.content));
  const [hit] = res.result.structuredContent.hits;
  assert.equal(hit.excerpt, 'rainfall');
  return JSON.parse(await readFile(at(`audit/${hit.receiptId}.json`), 'utf8'))
    .caller;
}

test('knolo-mcp serves legacy fallback and modern commit after probe', async (t) => {
  const at = await fixture(t);
  const assertStatus = (res) => {
    assert.equal(res.error, undefined, JSON.stringify(res));
    assert.equal(res.result.structuredContent.mounts[0].imageId, 'policy');
  };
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
    assertStatus(
      await rpc(3, 'tools/call', { name: 'knolo_status', arguments: {} })
    );
    assert.deepEqual(await searchCaller(rpc, at, 4), {
      agentId: 'mcp',
      sessionId: 't',
    });
  });
  await withProbed(at('c.json'), async ({ rpc }) => {
    assertStatus(
      await rpc(2, 'tools/call', {
        _meta: META,
        name: 'knolo_status',
        arguments: {},
      })
    );
  });
});

function clientMeta(name) {
  return {
    ...META,
    'io.modelcontextprotocol/clientInfo': { name, version: '1' },
  };
}

test('modern stdio search receipts use only the current request client name', async (t) => {
  const at = await fixture(t);
  await withProbed(at('c.json'), async ({ rpc }) => {
    assert.deepEqual(await searchCaller(rpc, at, 2, clientMeta('  atlas  ')), {
      agentId: 'mcp',
      sessionId: 'atlas',
    });
    assert.deepEqual(await searchCaller(rpc, at, 3, META), { agentId: 'mcp' });
    assert.deepEqual(await searchCaller(rpc, at, 4, clientMeta('maple')), {
      agentId: 'mcp',
      sessionId: 'maple',
    });
  });
});

test('configured sessionId takes precedence on modern stdio searches', async (t) => {
  const at = await fixture(t, 'fixed');
  await withProbed(at('c.json'), async ({ rpc }) => {
    assert.deepEqual(await searchCaller(rpc, at, 2, clientMeta('atlas')), {
      agentId: 'mcp',
      sessionId: 'fixed',
    });
  });
});
