// Run from any directory after building the workspaces. See the pack-share and
// receipt-bundle guides for the individual commands used here.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { review } from './review.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const packages = resolve(here, '../../packages');
const box = join(packages, 'box/bin/knolo-box.mjs');
const cli = join(packages, 'cli/bin/knolo.mjs');
const mcp = join(packages, 'mcp/bin/knolo-mcp.mjs');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const pin = json(join(here, 'pin.json'));
const ticket = json(process.argv[3] ?? join(here, 'ticket.json'));
const questions = {
  flush: 'flush layout with no offcut',
  return: 'return a reusable tail to inventory',
};

function environment(home) {
  const env = { HOME: home, USERPROFILE: home, TMPDIR: home, TMP: home, TEMP: home };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  return env;
}

function run(home, bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    env: environment(home),
    cwd: home,
    encoding: 'utf8',
    timeout: 30000,
    windowsHide: true,
  });
}

function build(publisher, reader) {
  const config = join(publisher, 'box.json');
  const skills = join(publisher, 'skills');
  const managed = join(publisher, 'managed');
  const share = join(publisher, 'export');
  mkdirSync(managed);
  mkdirSync(share);
  // Stage only the two sample files. A user's installed skills never enter the image.
  for (const mode of Object.keys(questions)) {
    const dir = join(skills, mode);
    mkdirSync(dir, { recursive: true });
    const source = readFileSync(join(here, 'skills', mode, 'SKILL.md'), 'utf8');
    writeFileSync(join(dir, 'SKILL.md'), source.replaceAll('\r\n', '\n'));
  }
  run(
    publisher,
    box,
    'init',
    '--config',
    config,
    '--skills',
    skills,
    '--managed-skills',
    managed,
    '--agent',
    'sample'
  );
  run(publisher, box, 'build', '--config', config);
  run(publisher, box, 'export', '--config', config, '--license', 'Apache-2.0', '--out', share);
  const boxDir = join(publisher, '.knolo/box');
  const { sha256, stateRoot } = json(join(boxDir, 'pins.json')).scopes.skills;
  assert.deepEqual({ sha256, stateRoot }, pin);
  copyFileSync(join(share, 'skills.v5'), join(reader, 'skills.v5'));
  copyFileSync(join(boxDir, 'policy.json'), join(reader, 'policy.json'));
}

function checkReceipt(reader, reviewer, config, mode, hit, receiptId) {
  const bundle = join(reviewer, mode + '.json');
  const pack = join(reviewer, 'skills.v5');
  run(reader, cli, 'receipt', 'export', receiptId, '--config', config, '--out', bundle, '--redact');
  // Replay with a third home containing only the shared image and redacted evidence.
  const checked = JSON.parse(run(reviewer, cli, 'receipt', 'verify', bundle, '--pack', pack));
  assert.equal(checked.ok, true);
  assert.equal(checked.decision, 'allow');
  assert.equal(checked.receiptId, receiptId);
  assert.equal(checked.redactedCaller, true);
  assert.equal(checked.integrity, 'record-and-replay');
  const { receipt } = json(bundle);
  assert.equal(receipt.query, questions[mode]);
  assert.equal(receipt.returned[0].objectId, hit.objectId);
  assert.equal(receipt.queryResult.hits[0].objectId, hit.objectId);
  const cite = JSON.parse(run(reviewer, cli, 'receipt', 'cite', bundle, '--pack', pack));
  assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
  return { verify: checked, cite };
}

function checked(tool, mode, response) {
  if (response.isError) {
    // Report the MCP error code without copying local paths into the output.
    const code = response.content[0]?.text?.match(/^[A-Z_]+(?=:)/)?.[0] ?? 'tool error';
    throw new Error(`${tool} failed for ${mode} (${code})`);
  }
  return response.structuredContent;
}

async function demo(root) {
  const publisher = join(root, 'publisher');
  const reader = join(root, 'reader');
  const reviewer = join(root, 'reviewer');
  for (const home of [publisher, reader, reviewer]) mkdirSync(home);
  build(publisher, reader);
  const config = join(reader, 'mcp.json');
  const pack = join(reader, 'skills.v5');
  copyFileSync(pack, join(reviewer, 'skills.v5'));
  run(
    reader,
    cli,
    'mount',
    'add',
    'sha256:' + pin.sha256,
    '--path',
    pack,
    '--policy',
    join(reader, 'policy.json'),
    '--config',
    config,
    '--id',
    'skills',
    '--agent',
    'receiver',
    '--audit-dir',
    join(reader, 'audit')
  );

  const client = new Client({ name: 'cut-list-review', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, '--config', config],
    cwd: reader,
    env: environment(reader),
  });
  const result = {};
  try {
    await client.connect(transport);
    for (const [mode, query] of Object.entries(questions)) {
      const searched = await client.callTool({
        name: 'knolo_search',
        arguments: { query, imageIds: ['skills'], limit: 1 },
      });
      const { hits, receipts } = checked('knolo_search', mode, searched);
      assert.equal(hits.length, 1);
      assert.equal(receipts.length, 1);
      const { imageId, objectId, stateRoot } = hits[0];
      assert.equal(stateRoot, pin.stateRoot);
      const read = await client.callTool({
        name: 'knolo_get',
        arguments: { imageId, objectId, stateRoot },
      });
      const { content } = checked('knolo_get', mode, read);
      const proof = checkReceipt(reader, reviewer, config, mode, hits[0], receipts[0].receiptId);
      result[mode] = { ...review({ ...ticket, mode }, content), proof };
    }
  } finally {
    await client.close();
  }
  if (!process.argv[3]) {
    assert.equal(result.flush.status, 'exact');
    assert.equal(result.return.balanceMm, '-3.2');
    assert.equal(result.return.shortfallMm, '103.2');
  }
  const summary = JSON.stringify(result, null, 2) + '\n';
  if (process.argv[2]) {
    const out = resolve(process.argv[2]);
    mkdirSync(out); // Existing files or directories belong to the caller.
    for (const file of ['skills.v5', 'flush.json', 'return.json']) {
      copyFileSync(join(reviewer, file), join(out, file));
    }
    writeFileSync(join(out, 'summary.json'), summary);
  }
  process.stdout.write(summary);
}

const root = mkdtempSync(join(tmpdir(), 'knolo-cut-list-'));
try {
  await demo(root);
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
