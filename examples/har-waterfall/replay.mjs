import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '@knolo/mcp';
import { sample } from './sample.mjs';
import { compareHar, notes } from './waterfall.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const box = path.resolve(here, '../../packages/box/bin/knolo-box.mjs');
const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
const query = 'quote waiting';
const recordTo = process.argv[2];
if (process.argv.length > 3)
  throw new Error('Expected at most one new destination directory');
const scratch = await mkdtemp(path.join(os.tmpdir(), 'knolo-waterfall-'));
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

function run(bin, ...args) {
  const r = spawnSync(process.execPath, [bin, ...args], {
    cwd: scratch,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, HOME: scratch, USERPROFILE: scratch },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout.trim();
}

async function publish() {
  const skills = path.join(scratch, 'skills');
  const conf = path.join(scratch, 'box.json');
  const out = path.join(scratch, 'public');
  // These labels are public descriptions of the synthetic fixture only.
  const docs = notes(compareHar(...sample), [
    'checkout document',
    'theme stylesheet',
    'quote',
    'related items',
  ]);
  for (const [name, [description, ...body]] of Object.entries(docs)) {
    const dir = path.join(skills, name);
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, 'SKILL.md'),
      `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\n${body.join('\n\n')}\n`
    );
  }
  await mkdir(path.join(scratch, 'managed'));
  run(
    box,
    'init',
    '--config',
    conf,
    '--skills',
    skills,
    '--managed-skills',
    path.join(scratch, 'managed'),
    '--agent',
    'publisher'
  );
  run(box, 'build', '--config', conf);
  run(box, 'export', '--config', conf, '--out', out, '--license', 'Apache-2.0');
  return out;
}

async function search(config) {
  const { server } = await createKnoloMcp(config);
  const client = new Client({ name: 'waterfall-reader', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(st), client.connect(ct)]);
    const answer = await client.callTool({
      name: 'knolo_search',
      arguments: { query, limit: 1 },
    });
    assert(!answer.isError, answer.content[0]?.text);
    const result =
      answer.structuredContent ?? JSON.parse(answer.content[0].text);
    assert.equal(result.hits.length, 1);
    const [hit] = result.hits;
    assert.match(
      hit.excerpt,
      /quote request R3 finished at 360 ms before and 500 ms after \(\+140 ms\)/
    );
    assert.match(hit.excerpt, /Start moved from 100 ms to 160 ms \(\+60 ms\)/);
    assert.match(
      hit.excerpt,
      /Waiting for the response changed from 170 ms to 250 ms \(\+80 ms\)/
    );
    assert.equal(hit.receiptId, result.receipts[0].receiptId);
    console.log(hit.excerpt);
    return hit.receiptId;
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

try {
  const out = await publish();
  const image = path.join(out, 'skills.v5');
  const { sha256, stateRoot } = (
    await readJson(path.join(out, 'export-report.json'))
  ).images[0];
  const config = {
    agentId: 'reader',
    auditDir: path.join(scratch, 'audit'),
    mounts: [
      {
        id: 'waterfall',
        path: image,
        sha256,
        stateRoot,
        policyPath: path.join(scratch, '.knolo/box/policy.json'),
        agents: ['reader'],
        principal: 'box:reader',
      },
    ],
  };
  const configFile = path.join(scratch, 'reader.json');
  await writeFile(configFile, JSON.stringify(config));
  const id = await search(config);
  const receipt = path.join(scratch, 'search.receipt.json');
  run(
    cli,
    'receipt',
    'export',
    id,
    '--config',
    configFile,
    '--redact',
    '--out',
    receipt
  );
  function verify(bundle) {
    const checked = JSON.parse(
      run(cli, 'receipt', 'verify', bundle, '--pack', image)
    );
    assert.equal(checked.ok, true);
    assert.equal(checked.decision, 'allow');
    assert.equal(checked.integrity, 'record-and-replay');
    assert.equal(checked.redactedCaller, true);
    const cite = JSON.parse(
      run(cli, 'receipt', 'cite', bundle, '--pack', image)
    );
    assert.deepEqual(cite.pack, { byteSha256: sha256, stateRoot });
    return { checked, cite };
  }
  const live = verify(receipt);
  assert.equal(live.checked.receiptId, id);

  if (recordTo) {
    // Require a new directory so re-recording never overwrites the checked-in proof.
    await mkdir(recordTo);
    await copyFile(image, path.join(recordTo, 'waterfall.v5'));
    await copyFile(receipt, path.join(recordTo, 'search.receipt.json'));
    console.log(JSON.stringify(live, null, 2));
  } else {
    // Live IDs and timestamps vary. Compare the image bytes and both query plans.
    const saved = path.join(here, 'search.receipt.json');
    assert.deepEqual(
      await readFile(image),
      await readFile(path.join(here, 'waterfall.v5'))
    );
    const original = await readJson(saved);
    const fresh = await readJson(receipt);
    assert.equal(original.receipt.query, query);
    assert.deepEqual(original.receipt.queryResult, fresh.receipt.queryResult);
    console.log(JSON.stringify(verify(saved), null, 2));
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
