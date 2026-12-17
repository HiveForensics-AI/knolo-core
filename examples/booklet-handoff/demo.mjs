// Build one public image, then retrieve and replay two conflicting job instructions.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { impose, proof, readRule } from './layout.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const packages = path.resolve(here, '../../packages');
const cli = path.join(packages, 'cli/bin/knolo.mjs');
const box = path.join(packages, 'box/bin/knolo-box.mjs');
const mcp = path.join(packages, 'mcp/bin/knolo-mcp.mjs');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const verification = path.join(here, 'verification');
const jobs = [
  { id: 'zine', query: 'fixed outside back cover', rule: 'keep-cover' },
  { id: 'packet', query: 'trailing blanks reader packet', rule: 'append' },
];

// Set both homes even when only one is used. Do not mount the user's own skills.
function localEnv(home) {
  const env = { HOME: home, USERPROFILE: home };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  return env;
}

function run(home, bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: home,
    env: localEnv(home),
    encoding: 'utf8',
    timeout: 30000,
  });
}

async function build(home, output) {
  const skill = path.join(home, 'skills/booklet');
  const empty = path.join(home, 'managed');
  const config = path.join(home, 'box.config.json');
  await mkdir(skill, { recursive: true });
  await mkdir(empty);
  const source = await readFile(path.join(here, 'handbook.md'), 'utf8');
  await writeFile(path.join(skill, 'SKILL.md'), source.replace(/\r\n?/g, '\n'));
  run(
    home,
    box,
    'init',
    '--config',
    config,
    '--skills',
    path.dirname(skill),
    '--managed-skills',
    empty,
    '--agent',
    'publisher'
  );
  run(home, box, 'build', '--config', config);
  // The export report contains a local path. Transfer just the image and policy.
  const staging = path.join(home, 'export');
  await mkdir(staging);
  run(
    home,
    box,
    'export',
    '--config',
    config,
    '--out',
    staging,
    '--license',
    'Apache-2.0'
  );
  const built = path.join(home, '.knolo/box');
  const { scopes } = await readJson(path.join(built, 'pins.json'));
  assert.deepEqual(Object.keys(scopes), ['skills']);
  const { sha256, stateRoot } = scopes.skills;
  const image = path.join(output, 'skills.v5');
  await copyFile(path.join(staging, 'skills.v5'), image);
  const digest = createHash('sha256')
    .update(await readFile(image))
    .digest('hex');
  assert.equal(digest, sha256);
  const pin = { sha256, stateRoot };
  assert.deepEqual(pin, await readJson(path.join(verification, 'pin.json')));
  assert.deepEqual(
    await readFile(image),
    await readFile(path.join(verification, 'skills.v5'))
  );
  console.log('pin', JSON.stringify(pin));
  await copyFile(
    path.join(built, 'policy.json'),
    path.join(output, 'policy.json')
  );
  assert.deepEqual(
    await readJson(path.join(output, 'policy.json')),
    await readJson(path.join(verification, 'policy.json'))
  );
  return pin;
}

async function ask(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, JSON.stringify(result.content));
  return result.structuredContent;
}

async function replay(home, image, file, pin, query, objectId) {
  const bundle = await readJson(file);
  assert.equal(bundle.receipt.query, query);
  assert.equal(bundle.receipt.queryResult.plan.limit, 2);
  assert.deepEqual(bundle.receipt.queryResult.hits, [
    { objectId, kind: 'chunk' },
  ]);
  assert.equal(bundle.redacted.caller, true);
  assert.equal(Object.hasOwn(bundle.receipt, 'caller'), false);
  const check = (verb) =>
    JSON.parse(run(home, cli, 'receipt', verb, file, '--pack', image));
  const verified = check('verify');
  assert.equal(verified.ok, true);
  assert.equal(verified.decision, 'allow');
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.stateRoot, pin.stateRoot);
  assert.equal(verified.byteSha256, pin.sha256);
  assert.equal(verified.receiptId, bundle.receipt.receiptId);
  const citation = check('cite');
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  const hash = createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
  assert.equal(citation.bundleSha256, 'sha256-' + hash);
  assert.deepEqual(citation.pack, {
    byteSha256: pin.sha256,
    stateRoot: pin.stateRoot,
  });
  console.log(path.basename(file), 'verify', JSON.stringify(verified));
  console.log(path.basename(file), 'cite', JSON.stringify(citation));
  return { verify: verified, cite: citation };
}

async function receive(home, output, pin) {
  const config = path.join(home, 'knolo-mcp.json');
  const image = path.join(output, 'skills.v5');
  const audit = path.join(home, 'audit');
  await mkdir(audit, { recursive: true });
  run(
    home,
    cli,
    'mount',
    'add',
    'sha256:' + pin.sha256,
    '--path',
    image,
    '--policy',
    path.join(output, 'policy.json'),
    '--config',
    config,
    '--id',
    'booklet',
    '--agent',
    'printer',
    '--audit-dir',
    audit
  );
  const client = new Client({ name: 'booklet-proof', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, '--config', config],
    cwd: home,
    env: localEnv(home),
  });
  const plans = [];
  const original = await readJson(path.join(verification, 'checks.json'));
  try {
    await client.connect(transport);
    // Request two hits so a tie cannot silently become an instruction.
    const search = (query) =>
      ask(client, 'knolo_search', {
        query,
        imageIds: ['booklet'],
        limit: 2,
      });
    const unspecified = await search('padding rule');
    assert.equal(unspecified.hits.length, 2);
    console.log(
      'Both padding rules matched. Ask which page belongs on the outside.'
    );
    for (const { id, query, rule } of jobs) {
      const result = await search(query);
      assert.equal(result.hits.length, 1, 'Expected one applicable rule');
      const { imageId, objectId, stateRoot } = result.hits[0];
      assert.equal(imageId, 'booklet');
      assert.equal(stateRoot, pin.stateRoot);
      const passage = await ask(client, 'knolo_get', {
        imageId,
        objectId,
        stateRoot,
      });
      const job = {
        pages: 10,
        binding: 'left',
        padding: readRule(passage.content),
      };
      assert.equal(job.padding, rule);
      const sheets = impose(job);
      const reading = proof(job, sheets);
      console.log(id, JSON.stringify({ job, sheets, reading }));
      plans.push({ job, sheets });

      assert.equal(result.receipts.length, 1);
      const { receiptId } = result.receipts[0];
      const bundle = path.join(output, id + '.receipt.json');
      run(
        home,
        cli,
        'receipt',
        'export',
        receiptId,
        '--config',
        config,
        '--redact',
        '--out',
        bundle
      );
      console.log('Fresh receipt');
      await replay(home, image, bundle, pin, query, objectId);
      console.log('Saved receipt');
      const saved = await replay(
        home,
        image,
        path.join(verification, path.basename(bundle)),
        pin,
        query,
        objectId
      );
      assert.deepEqual(saved, original[id]);
    }
  } finally {
    await client.close();
  }
  // Both receipts passed. The other job's sheet plan still fails at slot ten.
  assert.throws(() => proof(plans[0].job, plans[1].sheets), /slot 10/);
  console.log('The packet would put a blank on the back of the zine.');
}

if (process.argv.length > 3)
  throw new Error('Expected at most one new output directory');
const scratch = await mkdtemp(path.join(tmpdir(), 'knolo-booklet-'));
try {
  const output = path.join(scratch, 'public');
  await mkdir(output);
  const pin = await build(path.join(scratch, 'publisher'), output);
  await receive(path.join(scratch, 'receiver'), output, pin);
  if (process.argv[2]) {
    const destination = path.resolve(process.argv[2]);
    await mkdir(destination);
    for (const file of [
      'skills.v5',
      'policy.json',
      ...jobs.map(({ id }) => id + '.receipt.json'),
    ]) {
      await copyFile(path.join(output, file), path.join(destination, file));
    }
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
