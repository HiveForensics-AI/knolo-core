import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox, exportBox } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { inspectClip } from './diagnose.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, input = path.join(here, 'clip.json')] = process.argv.slice(2);
if (!out) throw new Error('Usage: node demo.mjs <new-directory> [events.json]');
const findings = inspectClip(JSON.parse(await readFile(input, 'utf8')));
const { pack } = JSON.parse(
  await readFile(path.join(here, 'deferred.receipt.json'), 'utf8')
);
const queries = {
  held: 'unmatched key press',
  deferred: 'deferred damper release',
  carry: 'pedal carryover',
};
const temp = await mkdtemp(path.join(tmpdir(), 'knolo-midi-'));
const image = path.join(temp, 'share', 'files.v5');
const policy = path.join(temp, 'box', 'policy.json');
const config = path.join(temp, 'mount.json');
const cli = (...args) =>
  execFileSync(
    process.execPath,
    [path.resolve(here, '../../packages/cli/bin/knolo.mjs'), ...args],
    {
      cwd: temp,
      encoding: 'utf8',
      env: { ...process.env, HOME: temp, USERPROFILE: temp },
    }
  );
const client = new Client({ name: 'midi-clip', version: '1.0.0' });

try {
  const box = {
    output: path.dirname(policy),
    grokHome: here,
    agents: ['piano'],
    scopes: {
      files: { roots: [path.join(here, 'notes')] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  await buildBox(box);
  const report = await exportBox({
    config: box,
    out: path.dirname(image),
    scopes: ['files'],
    license: 'Apache-2.0',
  });
  assert.equal(report.ok, true, JSON.stringify(report.findings));
  assert.deepEqual(report.findings, []);
  const { sha256, stateRoot } = report.images[0];
  assert.deepEqual(
    { byteSha256: sha256, stateRoot },
    pack,
    'Rebuild differs from the recorded pin'
  );
  await mkdir(path.join(temp, 'audit'));
  cli(
    'mount',
    'add',
    `sha256:${sha256}`,
    '--path',
    image,
    '--policy',
    policy,
    '--config',
    config,
    '--agent',
    'piano',
    '--audit-dir',
    path.join(temp, 'audit')
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      cwd: temp,
      args: [
        path.resolve(here, '../../packages/mcp/bin/knolo-mcp.mjs'),
        '--config',
        config,
      ],
      env: { HOME: temp, USERPROFILE: temp },
    })
  );
  const evidence = [];
  // Query once per diagnosis. No clip data enters the search or the receipt.
  for (const rule of new Set(findings.map((f) => f.rule))) {
    const answer = await client.callTool({
      name: 'knolo_search',
      arguments: { query: queries[rule], limit: 1 },
    });
    assert.ok(!answer.isError, JSON.stringify(answer.content));
    const [hit] = answer.structuredContent.hits;
    assert.ok(hit, `Missing guidance for ${queries[rule]}`);
    assert.equal(hit.match, 'all');
    assert.equal(hit.stateRoot, stateRoot);
    assert.ok(
      hit.excerpt.startsWith(`source: notes/${rule}.md\n`),
      hit.excerpt
    );
    const file = path.join(temp, `${rule}.receipt.json`);
    cli(
      'receipt',
      'export',
      hit.receiptId,
      '--config',
      config,
      '--redact',
      '--out',
      file
    );
    const verify = JSON.parse(cli('receipt', 'verify', file, '--pack', image));
    const cite = JSON.parse(cli('receipt', 'cite', file, '--pack', image));
    assert.equal(verify.ok, true);
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.decision, 'allow');
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.receiptId, hit.receiptId);
    assert.deepEqual(cite.pack, { byteSha256: sha256, stateRoot });
    evidence.push({ rule, guide: hit.excerpt, verify, cite });
  }
  await mkdir(out);
  const files = [
    image,
    policy,
    ...evidence.map((e) => path.join(temp, `${e.rule}.receipt.json`)),
  ];
  for (const file of files)
    await copyFile(
      file,
      path.join(out, path.basename(file)),
      constants.COPYFILE_EXCL
    );
  console.log(JSON.stringify({ findings, evidence }, null, 2));
} finally {
  try {
    await client.close();
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
