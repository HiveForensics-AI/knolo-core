import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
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
import { createInterface } from 'node:readline';
import { compareRuns } from './compare.mjs';

const example = import.meta.dirname;
const repository = path.resolve(example, '../..');
const box = path.join(repository, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(repository, 'packages/cli/bin/knolo.mjs');
const mcp = path.join(repository, 'packages/mcp/bin/knolo-mcp.mjs');
const prompts = [
  [
    'compare',
    'benchmark held-out paired comparison',
    /compare benchmark results/i,
  ],
  [
    'contract',
    'freeze evaluation contract metric evaluator version',
    /freeze the evaluation contract/i,
  ],
  [
    'report',
    'report paired evidence overclaiming candidate-only',
    /report paired evidence/i,
  ],
];

function run(program, ...args) {
  return execFileSync(process.execPath, [program, ...args], {
    encoding: 'utf8',
    timeout: 30_000,
  }).trim();
}

async function searchMountedPack(config) {
  const server = spawn(process.execPath, [mcp, '--config', config], {
    signal: AbortSignal.timeout(30_000),
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const closed = once(server, 'close');
  closed.catch(() => {});
  const lines = createInterface({ input: server.stdout });
  const incoming = lines[Symbol.asyncIterator]();
  const send = (message) =>
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');

  async function call(id, method, params) {
    send({ id, method, params });
    for (;;) {
      const message = await Promise.race([
        incoming.next(),
        closed.then(() => ({ done: true })),
      ]);
      assert.equal(message.done, false, 'MCP server closed before replying');
      const reply = JSON.parse(message.value);
      if (reply.id !== id) continue;
      assert.equal(reply.error, undefined, JSON.stringify(reply.error));
      return reply.result;
    }
  }

  try {
    const initialized = await call(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'benchmark-evidence-example', version: '1.0.0' },
    });
    assert.equal(initialized.serverInfo.name, 'knolo');
    send({ method: 'notifications/initialized' });
    const receipts = [];
    for (const [index, [name, query, expectedExcerpt]] of prompts.entries()) {
      const result = await call(index + 2, 'tools/call', {
        name: 'knolo_search',
        arguments: { query, imageIds: ['skills'] },
      });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      const { hits, receipts: matches } = result.structuredContent;
      assert.match(hits[0].excerpt, expectedExcerpt);
      assert.match(matches[0].receiptId, /^qr_/);
      receipts.push([name, matches[0].receiptId]);
    }
    return receipts;
  } finally {
    lines.close();
    server.stdin.end();
    server.kill();
    await closed.catch(() => {});
  }
}

async function checkEvaluationFixture() {
  const { baseline, candidate } = JSON.parse(
    await readFile(path.join(example, 'fixture.json'), 'utf8')
  );
  const incomplete = compareRuns(baseline, {
    ...candidate,
    examples: candidate.examples.slice(1),
  });
  const complete = compareRuns(baseline, candidate);
  assert.equal(incomplete.reason, 'different sample');
  assert.deepEqual(complete.paired, {
    both: 3,
    candidateOnly: 1,
    baselineOnly: 0,
    neither: 0,
  });
  return { incomplete, complete };
}

const scratch = await mkdtemp(path.join(tmpdir(), 'knolo-benchmark-evidence-'));
try {
  const config = path.join(scratch, 'box.json');
  await writeFile(
    config,
    JSON.stringify({
      output: 'box',
      grokHome: 'isolated',
      agentId: 'benchmark-pack',
      autoRebuild: false,
      scopes: {
        skills: { roots: [path.join(example, 'skills')] },
        files: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );

  run(box, 'build', '--config', config);
  const exported = path.join(scratch, 'export');
  run(
    box,
    'export',
    '--config',
    config,
    '--out',
    exported,
    '--license',
    'Apache-2.0'
  );
  const { scopes } = JSON.parse(
    await readFile(path.join(scratch, 'box/pins.json'), 'utf8')
  );
  const pack = path.join(exported, 'skills.v5');
  const receiver = path.join(scratch, 'receiver');
  const mount = path.join(receiver, 'knolo-mcp.json');
  const audit = path.join(receiver, 'audit');
  await mkdir(audit, { recursive: true });
  const mountedPack = path.join(receiver, 'skills.v5');
  const policy = path.join(receiver, 'policy.json');
  await copyFile(pack, mountedPack);
  await copyFile(path.join(scratch, 'box/policy.json'), policy);
  run(
    cli,
    'mount',
    'add',
    'sha256:' + scopes.skills.sha256,
    '--path',
    mountedPack,
    '--policy',
    policy,
    '--config',
    mount,
    '--id',
    'skills',
    '--agent',
    'reviewer',
    '--audit-dir',
    audit
  );

  const receipts = [];
  for (const [name, receiptId] of await searchMountedPack(mount)) {
    const bundle = path.join(receiver, name + '.receipt.json');
    run(
      cli,
      'receipt',
      'export',
      receiptId,
      '--config',
      mount,
      '--out',
      bundle,
      '--redact'
    );
    const verification = JSON.parse(
      run(cli, 'receipt', 'verify', bundle, '--pack', mountedPack)
    );
    const citation = JSON.parse(
      run(cli, 'receipt', 'cite', bundle, '--pack', mountedPack)
    );
    assert.equal(verification.ok, true);
    assert.equal(verification.stateRoot, scopes.skills.stateRoot);
    assert.equal(verification.redactedCaller, true);
    receipts.push({ name, verification, citation });
  }

  const modified = await readFile(mountedPack);
  modified[modified.length - 1] ^= 1;
  const modifiedPath = path.join(receiver, 'modified.v5');
  await writeFile(modifiedPath, modified);
  const rejection = spawnSync(
    process.execPath,
    [
      cli,
      'receipt',
      'verify',
      path.join(receiver, 'compare.receipt.json'),
      '--pack',
      modifiedPath,
    ],
    { encoding: 'utf8', timeout: 30_000 }
  );
  assert.equal(rejection.error, undefined);
  assert.equal(rejection.signal, null);
  assert.notEqual(rejection.status, 0);
  assert.match(rejection.stdout + rejection.stderr, /digest|sha256/i);

  const report = {
    pin: { sha256: scopes.skills.sha256, stateRoot: scopes.skills.stateRoot },
    receipts,
    modifiedImageRejected: true,
    comparison: await checkEvaluationFixture(),
  };
  if (process.argv[2]) {
    const out = path.resolve(process.argv[2]);
    await mkdir(out);
    await copyFile(mountedPack, path.join(out, 'skills.v5'));
    for (const { name } of receipts) {
      const filename = name + '.receipt.json';
      await copyFile(path.join(receiver, filename), path.join(out, filename));
    }
    await writeFile(
      path.join(out, 'verification.json'),
      JSON.stringify(report, null, 2) + '\n'
    );
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await rm(scratch, { recursive: true, force: true });
}
