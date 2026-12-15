import './offline.cjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  copyFile,
  cp,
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
import { buildBox, exportBox } from '../../packages/box/dist/index.js';
import { mountKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import { sha256 } from './assess.mjs';
import { assessScenarios, loadFixture, scenarios } from './fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const saved = path.join(here, 'verification');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const offline = path.join(here, 'offline.cjs');
const execute = promisify(execFile);
const record = process.argv.slice(2).includes('--record');
assert.ok(
  process.argv.slice(2).every((arg) => arg === '--record'),
  'Usage: node run.mjs [--record]'
);

const queries = [
  {
    name: 'manifest',
    skill: 'manifest-inventory',
    query: 'enumerate received inventory',
  },
  {
    name: 'bytes',
    skill: 'byte-integrity',
    query: 'bytes decoding decompression',
  },
  {
    name: 'custody',
    skill: 'custody-continuity',
    query: 'releasing custodian previous',
  },
  {
    name: 'hold',
    skill: 'discrepancy-hold',
    query: 'preserve discrepancy correction',
  },
  {
    name: 'trust',
    skill: 'trust-limits',
    query: 'receipt authenticate collector',
  },
];

async function json(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function putJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

function environment(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const name of Object.keys(env)) {
    if (
      name.startsWith('KNOLO_') ||
      name === 'GROK_HOME' ||
      name === 'NODE_OPTIONS'
    )
      delete env[name];
  }
  return env;
}

async function receipt(args, cwd, env) {
  const { stdout } = await execute(
    process.execPath,
    ['--require', offline, cli, 'receipt', ...args],
    {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: 1024 * 1024,
    }
  );
  return JSON.parse(stdout);
}

async function build(root) {
  const skills = path.join(root, 'skills');
  await cp(path.join(here, 'skills'), skills, { recursive: true });
  const output = path.join(root, 'built');
  const config = {
    output,
    grokHome: root,
    agents: ['publisher'],
    agentId: 'publisher',
    scopes: {
      files: { roots: [] },
      skills: { roots: [skills] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const built = await buildBox(config, new Date('2026-12-15T00:00:00.000Z'));
  assert.deepEqual(Object.keys(built.scopes), ['skills']);
  assert.deepEqual(built.skipped, []);
  const out = path.join(root, 'exported');
  const report = await exportBox({
    config,
    out,
    license: 'Apache-2.0',
    scopes: ['skills'],
  });
  assert.equal(report.ok, true);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.overrides, []);
  const image = await readFile(path.join(out, 'skills.v5'));
  const mounted = mountKnowledgeImageV5(image);
  const policy = await readFile(path.join(output, 'policy.json'));
  assert.equal(sha256(image), built.scopes.skills.sha256);
  assert.equal(mounted.stateRoot, built.scopes.skills.stateRoot);
  for (const object of mounted.objects) {
    if (object.kind === 'chunk') {
      assert.equal(object.meta.scope, 'skills');
      assert.match(object.meta.path, /^skills\/[a-z-]+\/SKILL\.md$/);
    }
  }
  return {
    image,
    policy,
    pin: {
      sha256: sha256(image),
      stateRoot: mounted.stateRoot,
      bytes: image.length,
      chunks: report.images[0].chunks,
      license: 'Apache-2.0',
    },
    report: {
      ...report,
      images: report.images.map((entry) => ({ ...entry, path: 'skills.v5' })),
    },
  };
}

async function queryPack(consumer, pin, env) {
  const config = {
    agentId: 'reviewer',
    auditDir: path.join(consumer, 'audit'),
    mounts: [
      {
        id: 'evidence-handoff',
        path: path.join(consumer, 'skills.v5'),
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath: path.join(consumer, 'policy.json'),
        agents: ['reviewer'],
        principal: 'box:reader',
      },
    ],
  };
  const configPath = path.join(consumer, 'knolo-mcp.json');
  await putJson(configPath, config);
  const client = new Client({
    name: 'evidence-handoff-review',
    version: '1.0.0',
  });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      '--require',
      offline,
      path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs'),
      '--config',
      configPath,
    ],
    cwd: consumer,
    env,
    stderr: 'pipe',
  });
  let stderr = '';
  transport.stderr?.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-8192);
  });
  async function call(name, args) {
    const result = await client.callTool(
      { name, arguments: args },
      { timeout: 30_000 }
    );
    assert.notEqual(result.isError, true, `${name}: ${JSON.stringify(result)}`);
    return result.structuredContent;
  }
  const retrieved = [];
  try {
    await client.connect(transport, { timeout: 30_000 });
    for (const { name, query, skill } of queries) {
      const result = await call('knolo_search', { query, limit: 8 });
      const source = `skills/${skill}/SKILL.md`;
      const hit = result.hits.find((item) =>
        item.excerpt.includes(`source: ${source}\n`)
      );
      assert.ok(hit, `Expected ${source} for query ${query}`);
      const got = await call('knolo_get', {
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: pin.stateRoot,
      });
      assert.ok(got.content.includes(`source: ${source}\n`));
      assert.equal(result.receipts.length, 1);
      const bundle = path.join(consumer, `${name}.bundle.json`);
      await receipt(
        [
          'export',
          result.receipts[0].receiptId,
          '--config',
          configPath,
          '--redact',
          '--out',
          bundle,
        ],
        consumer,
        env
      );
      const exported = await json(bundle);
      assert.deepEqual(exported.redacted, { caller: true });
      assert.equal(exported.receipt.caller, undefined);
      retrieved.push({
        name,
        query,
        source,
        objectId: hit.objectId,
        content: got.content,
      });
    }
    const verified = await call('knolo_verify', {});
    assert.equal(verified.results[0].valid, true);
  } catch (error) {
    throw new Error(`${error.message}\n${stderr}`, { cause: error });
  } finally {
    await client.close();
    await transport.close();
  }
  return retrieved;
}

async function verifyReceipts(dir, env) {
  const results = [];
  for (const { name } of queries) {
    const bundle = `${name}.bundle.json`;
    const verify = await receipt(
      ['verify', bundle, '--pack', 'skills.v5'],
      dir,
      env
    );
    assert.equal(verify.ok, true);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.decision, 'allow');
    const cite = await receipt(
      ['cite', bundle, '--pack', 'skills.v5'],
      dir,
      env
    );
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(
      cite.pack.byteSha256,
      sha256(await readFile(path.join(dir, 'skills.v5')))
    );
    results.push({ name, verify, cite });
  }
  return results;
}

async function negativeReceiptControls(dir, env) {
  const bytes = await readFile(path.join(dir, 'skills.v5'));
  bytes[bytes.length - 1] ^= 1;
  await writeFile(path.join(dir, 'changed.v5'), bytes);
  const bundle = await json(path.join(dir, 'custody.bundle.json'));
  bundle.receipt.query = 'an invented query';
  await putJson(path.join(dir, 'changed.bundle.json'), bundle);
  for (const args of [
    ['verify', 'custody.bundle.json', '--pack', 'changed.v5'],
    ['verify', 'changed.bundle.json', '--pack', 'skills.v5'],
  ]) {
    await assert.rejects(receipt(args, dir, env), (error) => error.code === 1);
  }
}

const work = await mkdtemp(path.join(tmpdir(), 'knolo-evidence-handoff-'));
try {
  const first = await build(path.join(work, 'publisher-a'));
  const second = await build(path.join(work, 'publisher-b'));
  assert.deepEqual(
    first.image,
    second.image,
    'Builds in different directories must be byte-identical.'
  );
  const assessments = assessScenarios(await loadFixture());
  for (const [index, assessment] of assessments.entries()) {
    assert.equal(assessment.status, scenarios[index].status);
    assert.deepEqual(
      assessment.issues.map((issue) => issue.code),
      scenarios[index].codes
    );
  }
  const consumer = path.join(work, 'consumer');
  await mkdir(consumer);
  const env = environment(consumer);
  await writeFile(path.join(consumer, 'skills.v5'), first.image);
  await writeFile(path.join(consumer, 'policy.json'), first.policy);
  const retrieved = await queryPack(consumer, first.pin, env);
  const fresh = await verifyReceipts(consumer, env);
  await negativeReceiptControls(consumer, env);
  if (record) {
    await mkdir(saved, { recursive: true });
    await writeFile(path.join(saved, 'skills.v5'), first.image);
    await writeFile(path.join(saved, 'policy.json'), first.policy);
    await putJson(path.join(saved, 'pin.json'), first.pin);
    await putJson(path.join(saved, 'export-report.json'), first.report);
    await putJson(path.join(saved, 'assessments.json'), assessments);
    await putJson(path.join(saved, 'retrieval.json'), retrieved);
    await putJson(path.join(saved, 'receipt-results.json'), fresh);
    for (const { name } of queries)
      await copyFile(
        path.join(consumer, `${name}.bundle.json`),
        path.join(saved, `${name}.bundle.json`)
      );
  } else {
    assert.deepEqual(
      await readFile(path.join(saved, 'skills.v5')),
      first.image
    );
    assert.deepEqual(
      await readFile(path.join(saved, 'policy.json')),
      first.policy
    );
    assert.deepEqual(await json(path.join(saved, 'pin.json')), first.pin);
    assert.deepEqual(
      await json(path.join(saved, 'export-report.json')),
      first.report
    );
    assert.deepEqual(
      await json(path.join(saved, 'assessments.json')),
      assessments
    );
    assert.deepEqual(await json(path.join(saved, 'retrieval.json')), retrieved);
    // The offline reviewer receives only the committed image and receipt bundles.
    const reviewer = path.join(work, 'offline-reviewer');
    await mkdir(reviewer);
    for (const file of [
      'skills.v5',
      ...queries.map(({ name }) => `${name}.bundle.json`),
    ]) {
      await copyFile(path.join(saved, file), path.join(reviewer, file));
    }
    const recorded = await verifyReceipts(reviewer, environment(reviewer));
    assert.deepEqual(
      recorded,
      await json(path.join(saved, 'receipt-results.json'))
    );
    await negativeReceiptControls(reviewer, environment(reviewer));
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        pin: first.pin,
        reproducibleBuild: true,
        mcpQueries: retrieved.length,
        replayedReceipts: fresh.length,
        negativeReceiptControls: 2,
        scenarios: assessments.map(({ name, status }) => ({ name, status })),
        originAuthenticated: false,
        claimTruthEstablished: false,
      },
      null,
      2
    )
  );
} finally {
  const resolved = path.resolve(work);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith('knolo-evidence-handoff-'));
  await rm(resolved, { recursive: true, force: true });
}
