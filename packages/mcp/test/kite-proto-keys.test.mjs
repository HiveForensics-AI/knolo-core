import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../dist/index.js';

const withProto = (obj, val = { injected: true }) =>
  JSON.parse(
    `${JSON.stringify(obj).slice(0, -1)},"__proto__":${JSON.stringify(val)}}`
  );

test('KITE MCP tools reject own __proto__ keys instead of stripping them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-kite-proto-'));
  const policy = { version: 1, default: 'allow', rules: [] };
  const bytes = new TextEncoder().encode('Annual refunds require VP approval.');
  const objects = [{ kind: 'chunk', bytes, meta: { namespace: 'policy' } }];
  const image = createKnowledgeImageV5({ policy, objects });
  const img = join(root, 'kite.v5');
  const pol = join(root, 'policy.json');
  const auditDir = join(root, 'audit');
  const base = new URL('../../../examples/kite-policy/', import.meta.url);
  const doc = async (n) => JSON.parse(await readFile(new URL(n, base), 'utf8'));
  await writeFile(img, image.bytes);
  await writeFile(pol, JSON.stringify(policy));
  const [contract, rules, completeness] = await Promise.all(
    ['contract.json', 'rules.json', 'completeness.json'].map(doc)
  );
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  const mount = {
    id: 'kite',
    path: img,
    sha256,
    stateRoot: image.stateRoot,
    policyPath: pol,
    agents: ['mcp'],
    principal: 'agent:mcp',
    kite: {},
  };
  const cfg = { agentId: 'mcp', auditDir, mounts: [mount] };
  const { server } = await createKnoloMcp(cfg);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'kite-proto-test', version: '1.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  const call = (name, args) => client.callTool({ name, arguments: args });
  try {
    const { tools } = await client.listTools();
    const verify = tools.find((t) => t.name === 'knolo_kite_verify');
    assert.equal(verify.inputSchema.properties.certificate.type, 'object');
    assert.equal(verify.inputSchema.properties.contract.type, 'object');
    const docs = { contract, rules, completeness };
    const nulls = { changes: null, bounds: null, graph: null };
    const baseArgs = { mountId: 'kite', ...docs, ...nulls, asOf: '2026-11-10' };
    const ev = await call('knolo_kite_evaluate', baseArgs);
    assert.notEqual(ev.isError, true);
    const cert = ev.structuredContent.certificate;
    const ok = await call('knolo_kite_verify', {
      ...baseArgs,
      certificate: cert,
    });
    assert.equal(ok.structuredContent.ok, true);
    const receiptsBefore = (await readdir(auditDir)).length;
    const changes = { format: 'knolo-kite-changes-1', changes: [] };
    const graph = { semanticRoot: `sha256-${'0'.repeat(64)}` };
    for (const [tool, field, value] of [
      ['knolo_kite_verify', 'certificate', withProto(cert)],
      ['knolo_kite_evaluate', 'contract', withProto(contract, null)],
      ['knolo_kite_evaluate', 'rules', withProto(rules)],
      ['knolo_kite_evaluate', 'completeness', withProto(completeness)],
      ['knolo_kite_evaluate', 'changes', withProto(changes)],
      ['knolo_kite_evaluate', 'bounds', withProto({ maxWorlds: 8 })],
      ['knolo_kite_evaluate', 'graph', withProto(graph)],
    ]) {
      const res = await call(tool, { ...baseArgs, [field]: value });
      assert.equal(res.isError, true, `${tool}:${field}`);
      assert.equal(res.structuredContent, undefined);
      assert.match(res.content[0].text, /__proto__/);
    }
    assert.equal((await readdir(auditDir)).length, receiptsBefore);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});
