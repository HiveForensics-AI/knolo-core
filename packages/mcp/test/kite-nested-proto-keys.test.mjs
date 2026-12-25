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

test('KITE MCP tools reject nested own __proto__ keys in objects and arrays', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-kite-nested-proto-'));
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
  const { server } = await createKnoloMcp({
    agentId: 'mcp',
    auditDir,
    mounts: [mount],
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: 'kite-nested-proto-test',
    version: '1.0.0',
  });
  await Promise.all([server.connect(st), client.connect(ct)]);
  const call = (name, args) => client.callTool({ name, arguments: args });
  try {
    const baseArgs = {
      mountId: 'kite',
      contract,
      rules,
      completeness,
      changes: null,
      bounds: null,
      graph: null,
      asOf: '2026-11-10',
    };
    const ev = await call('knolo_kite_evaluate', baseArgs);
    assert.notEqual(ev.isError, true);
    const cert = ev.structuredContent.certificate;
    const receiptsBefore = (await readdir(auditDir)).length;

    const nestedContract = structuredClone(contract);
    nestedContract.obligations[0] = withProto(nestedContract.obligations[0]);

    const nestedRules = structuredClone(rules);
    nestedRules.conflicts[0] = withProto(nestedRules.conflicts[0]);

    const nestedCompleteness = {
      format: 'knolo-kite-completeness-1',
      declarations: [
        withProto({ id: 'register', collection: 'approvals', signed: true }),
      ],
    };

    const nestedChanges = {
      format: 'knolo-kite-changes-1',
      changes: [
        withProto({ id: 'c1', kind: 'retract', obligationId: 'approval' }),
      ],
    };

    const nestedGraph = {
      semanticRoot: `sha256-${'0'.repeat(64)}`,
      provenance: withProto({ producer: 'test' }),
    };

    const nestedCert = {
      ...cert,
      witness: withProto({ changeId: 'c1' }),
    };

    for (const [tool, field, value] of [
      ['knolo_kite_evaluate', 'contract', nestedContract],
      ['knolo_kite_evaluate', 'rules', nestedRules],
      ['knolo_kite_evaluate', 'completeness', nestedCompleteness],
      ['knolo_kite_evaluate', 'changes', nestedChanges],
      ['knolo_kite_evaluate', 'graph', nestedGraph],
      ['knolo_kite_verify', 'certificate', nestedCert],
    ]) {
      const res = await call(tool, { ...baseArgs, [field]: value });
      assert.equal(res.isError, true, `${tool}:${field} should fail`);
      assert.equal(res.structuredContent, undefined);
      assert.match(res.content[0].text, /__proto__/);
    }

    assert.equal((await readdir(auditDir)).length, receiptsBefore);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});
