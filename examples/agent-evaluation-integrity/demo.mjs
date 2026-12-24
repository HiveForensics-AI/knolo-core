import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  copyFileSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { evaluate, scenarios, sha256 } from './evaluate.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const box = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const mcp = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const tmp = mkdtempSync(path.join(tmpdir(), 'knolo-agent-evaluation-'));
const output = path.join(tmp, 'output');
const publisher = path.join(tmp, 'publisher');
const boxOutput = path.join(publisher, 'image');
const config = path.join(publisher, 'box.config.json');
const receiver = path.join(tmp, 'receiver');
const mountConfig = path.join(receiver, 'knolo-mcp.json');
const auditDir = path.join(receiver, 'audit');
const recorded = process.argv[2];
const env = Object.fromEntries(
  ['PATH', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR']
    .filter((key) => process.env[key] !== undefined)
    .map((key) => [key, process.env[key]])
);
Object.assign(env, { HOME: publisher, USERPROFILE: publisher });

function run(bin, args, expectedError) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: tmp,
    encoding: 'utf8',
    env,
    timeout: 60000,
  });
  if (result.error) throw result.error;
  assert.ok(result.status !== null, 'child terminated by signal');
  if (expectedError) {
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, expectedError);
    return result.stderr.trim();
  }
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

const writeJSON = (filename, value) =>
  writeFileSync(filename, JSON.stringify(value, null, 2) + '\n');
const readJSON = (filename) => JSON.parse(readFileSync(filename, 'utf8'));
const queries = [
  {
    name: 'oracle',
    query: 'independent oracle replay',
    match: 'Independent oracle replay',
  },
  {
    name: 'provenance',
    query: 'verifier provenance contract drift',
    match: 'Verifier provenance and contract drift',
  },
  {
    name: 'boundaries',
    query: 'claim boundaries evaluation evidence',
    match: 'Claim boundaries for evaluation evidence',
  },
];

try {
  mkdirSync(output);
  mkdirSync(publisher);
  mkdirSync(auditDir, { recursive: true });
  // Explicit scope roots: never inspect the user's real home or private memory.
  writeJSON(config, {
    output: boxOutput,
    grokHome: publisher,
    agents: ['box'],
    agentId: 'box',
    scopes: {
      skills: { roots: [path.join(here, 'skills')] },
      files: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
    autoRebuild: false,
  });
  run(box, ['build', '--config', config]);
  const pins = readJSON(path.join(boxOutput, 'pins.json'));
  assert.deepEqual(Object.keys(pins.scopes), ['skills']);
  const { sha256: byteSha256, stateRoot } = pins.scopes.skills;
  const exportReport = JSON.parse(
    run(box, [
      'export',
      '--config',
      config,
      '--out',
      output,
      '--license',
      'Apache-2.0',
    ])
  );
  assert.equal(exportReport.ok, true);
  assert.deepEqual(exportReport.findings, []);
  assert.deepEqual(exportReport.overrides, []);
  assert.deepEqual(
    exportReport.images.map((image) => image.scope),
    ['skills']
  );
  const image = path.join(output, 'skills.v5');
  const policy = path.join(output, 'policy.json');
  copyFileSync(path.join(boxOutput, 'policy.json'), policy);
  assert.equal(sha256(readFileSync(image)), byteSha256);
  const pin = { byteSha256, stateRoot, license: 'Apache-2.0' };
  writeJSON(path.join(output, 'pin.json'), pin);
  // Preserve exporter findings and pins, but not absolute temporary paths.
  writeJSON(path.join(output, 'export-report.json'), {
    ...exportReport,
    images: exportReport.images.map((entry) => ({
      ...entry,
      path: entry.scope + '.v5',
    })),
  });
  run(cli, ['verify', image]);
  run(cli, [
    'mount',
    'add',
    'sha256:' + byteSha256,
    '--path',
    image,
    '--policy',
    policy,
    '--config',
    mountConfig,
    '--id',
    'skills',
    '--agent',
    'fixture-reviewer',
    '--audit-dir',
    auditDir,
  ]);

  const client = new Client({
    name: 'evaluation-integrity-demo',
    version: '1.0.0',
  });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, '--config', mountConfig],
    cwd: tmp,
    env,
    stderr: 'inherit',
  });
  const verification = {};
  try {
    await client.connect(transport);
    for (const { name, query, match } of queries) {
      const result = await client.callTool({
        name: 'knolo_search',
        arguments: { query, imageIds: ['skills'] },
      });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      const payload = result.structuredContent;
      const hit = payload.hits[0];
      assert.ok(hit.excerpt.includes(match), JSON.stringify(hit));
      assert.equal(hit.stateRoot, stateRoot);
      const receiptId = payload.receipts[0].receiptId;
      assert.match(receiptId, /^qr_/);
      const bundle = path.join(output, name + '.receipt.json');
      run(cli, [
        'receipt',
        'export',
        receiptId,
        '--config',
        mountConfig,
        '--redact',
        '--out',
        bundle,
      ]);
      const verify = JSON.parse(
        run(cli, ['receipt', 'verify', bundle, '--pack', image])
      );
      const cite = JSON.parse(
        run(cli, ['receipt', 'cite', bundle, '--pack', image])
      );
      assert.equal(verify.ok, true);
      assert.equal(verify.integrity, 'record-and-replay');
      assert.equal(verify.decision, 'allow');
      assert.equal(verify.redactedCaller, true);
      assert.equal(cite.version, 'knolo-verified-answer-v1');
      assert.equal(cite.pack.byteSha256, byteSha256);
      assert.equal(cite.pack.stateRoot, stateRoot);
      writeJSON(path.join(output, name + '.verify.json'), verify);
      writeJSON(path.join(output, name + '.cite.json'), cite);
      verification[name] = {
        receiptId,
        verified: true,
        citation: cite.bundleSha256,
      };
    }
  } finally {
    await client.close();
  }

  const reference = path.join(output, 'oracle.receipt.json');
  const modified = readJSON(reference);
  modified.receipt.queryResult.plan.textQuery.terms[0].text = 'wrong-term';
  const badReceipt = path.join(tmp, 'tampered.receipt.json');
  writeJSON(badReceipt, modified);
  const receiptError = run(
    cli,
    ['receipt', 'verify', badReceipt, '--pack', image],
    /query result mismatch/i
  );
  const badImage = path.join(tmp, 'tampered.v5');
  const bytes = readFileSync(image);
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(badImage, bytes);
  const imageError = run(
    cli,
    ['receipt', 'verify', reference, '--pack', badImage],
    /pack byte digest mismatch/i
  );

  const reports = scenarios.map(evaluate);
  assert.deepEqual(
    reports.map((report) => report.decision),
    ['accept-checks', 'withhold', 'withhold', 'withhold']
  );
  writeJSON(path.join(output, 'evaluation-report.json'), {
    pin,
    reports,
    guidanceReceipts: verification,
    claim:
      'Receipts verify guidance retrieval, not the correctness of the candidate.',
    tamperedReceiptRejected: true,
    tamperedImageRejected: true,
    tamperErrors: { receipt: receiptError, image: imageError },
  });

  if (recorded) {
    // A caller-provided new directory captures the actual run, never overwrites fixtures.
    const dest = path.resolve(recorded);
    mkdirSync(dest);
    for (const file of readdirSync(output))
      copyFileSync(path.join(output, file), path.join(dest, file));
  } else {
    const frozen = path.join(here, 'verification');
    assert.deepEqual(
      readJSON(path.join(frozen, 'pin.json')),
      pin,
      'rebuild matches committed pin'
    );
    const frozenImage = path.join(frozen, 'skills.v5');
    assert.deepEqual(readFileSync(frozenImage), readFileSync(image));
    assert.deepEqual(
      readJSON(path.join(frozen, 'policy.json')),
      readJSON(policy)
    );
    const frozenReport = readJSON(path.join(frozen, 'evaluation-report.json'));
    assert.deepEqual(frozenReport.pin, pin);
    assert.deepEqual(frozenReport.reports, reports);
    for (const { name } of queries) {
      const receipt = path.join(frozen, name + '.receipt.json');
      const frozenVerify = JSON.parse(
        run(cli, ['receipt', 'verify', receipt, '--pack', frozenImage])
      );
      const frozenCite = JSON.parse(
        run(cli, ['receipt', 'cite', receipt, '--pack', frozenImage])
      );
      assert.deepEqual(
        frozenVerify,
        readJSON(path.join(frozen, name + '.verify.json'))
      );
      assert.deepEqual(
        frozenCite,
        readJSON(path.join(frozen, name + '.cite.json'))
      );
      assert.deepEqual(frozenReport.guidanceReceipts[name], {
        receiptId: frozenVerify.receiptId,
        verified: true,
        citation: frozenCite.bundleSha256,
      });
    }
  }
  console.log(
    JSON.stringify(
      {
        ...pin,
        verification,
        tamperedReceiptRejected: true,
        tamperedImageRejected: true,
        decisions: reports.map(({ id, decision, reasons }) => ({
          id,
          decision,
          reasons,
        })),
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
