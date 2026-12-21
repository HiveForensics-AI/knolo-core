import assert from 'node:assert/strict';
import {
  copyFileSync,
  constants,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '@knolo/mcp';
import { build, here, run } from './build.mjs';
import { lint } from './lint.mjs';

const pin = JSON.parse(readFileSync(join(here, 'pin.json'), 'utf8'));

async function citeRules(home, rules) {
  const image = join(home, 'pack/skills.v5');
  const policyPath = join(home, '.knolo/box/policy.json');
  const auditDir = join(home, 'audit');
  const agentId = 'caption-reviewer';
  const { server } = await createKnoloMcp({
    agentId,
    auditDir,
    mounts: [
      {
        id: 'rules',
        path: image,
        ...pin,
        policyPath,
        agents: [agentId],
        principal: 'box:reader',
      },
    ],
  });
  const client = new Client({ name: 'caption-qa', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const citations = {};
  try {
    await Promise.all([server.connect(st), client.connect(ct)]);
    const check = await client.callTool({
      name: 'knolo_verify',
      arguments: { imageId: 'rules' },
    });
    assert.equal(check.structuredContent?.results[0].valid, true);
    for (const rule of rules) {
      const result = await client.callTool({
        name: 'knolo_search',
        arguments: { query: rule, limit: 2 },
      });
      assert.ok(!result.isError);
      const { hits } = result.structuredContent;
      assert.equal(hits.length, 1);
      const hit = hits[0];
      assert.equal(hit.stateRoot, pin.stateRoot);
      assert.ok(hit.excerpt.includes('# ' + rule + ' '));
      const bundle = join(home, rule + '.receipt.json');
      run(
        home,
        'cli',
        'receipt',
        'export',
        hit.receiptId,
        '--audit-dir',
        auditDir,
        '--policy',
        policyPath,
        '--redact',
        '--out',
        bundle
      );
      const receipt = (cmd) =>
        JSON.parse(run(home, 'cli', 'receipt', cmd, bundle, '--pack', image));
      const verification = receipt('verify');
      assert.equal(verification.ok, true);
      assert.equal(verification.decision, 'allow');
      assert.equal(verification.integrity, 'record-and-replay');
      assert.equal(verification.redactedCaller, true);
      const citation = receipt('cite');
      assert.equal(citation.pack.byteSha256, pin.sha256);
      assert.equal(citation.pack.stateRoot, pin.stateRoot);
      citations[rule] = {
        objectId: hit.objectId,
        guidance: hit.excerpt,
        verification,
        citation,
      };
    }
    return citations;
  } finally {
    await client.close();
    await server.close();
  }
}

const [input = join(here, 'demo.srt'), output, ...extra] =
  process.argv.slice(2);
if (extra.length)
  throw new Error('Usage: node run.mjs [file.srt [new-directory]]');
const text = new TextDecoder('utf-8', { fatal: true }).decode(
  readFileSync(input)
);
const report = lint(text);
const rules = new Set(report.findings.map((f) => f.rule));
const home = mkdtempSync(join(tmpdir(), 'knolo-captions-'));
try {
  assert.deepEqual(build(home), pin, 'Rebuilt rule pack differs from pin.json');
  const citations = await citeRules(home, rules);
  const json = JSON.stringify({ ...report, pin, citations }, null, 2) + '\n';
  if (output) {
    mkdirSync(output, { mode: 0o700 });
    const save = (file, name) =>
      copyFileSync(file, join(output, name), constants.COPYFILE_EXCL);
    save(join(home, 'pack/skills.v5'), 'skills.v5');
    save(join(home, '.knolo/box/policy.json'), 'policy.json');
    for (const rule of rules) {
      const name = rule + '.receipt.json';
      save(join(home, name), name);
    }
    writeFileSync(join(output, 'report.json'), json, { flag: 'wx' });
  }
  process.stdout.write(json);
} finally {
  rmSync(home, { recursive: true, force: true });
}
