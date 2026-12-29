// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { assess } from './migration.mjs';
import { scenarios } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const box = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcp = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const tmp = mkdtempSync(path.join(tmpdir(), 'knolo-embedding-cutover-'));
const publisher = path.join(tmp, 'publisher');
const reader = path.join(tmp, 'reader');
const boxOutput = path.join(publisher, 'box');
const output = path.join(tmp, 'export');
const config = path.join(publisher, 'box.json');
const mountConfig = path.join(reader, 'mount.json');
const auditDir = path.join(reader, 'audit');
const committed = path.join(here, 'verification');
const record = process.argv.includes('--record');
const readJSON = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJSON = (file, data) =>
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const hash = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex');
const environment = (home) => ({
  ...Object.fromEntries(
    ['PATH', 'Path', 'SYSTEMROOT', 'WINDIR', 'TMP', 'TEMP', 'TMPDIR']
      .filter((k) => process.env[k] !== undefined)
      .map((k) => [k, process.env[k]])
  ),
  HOME: home,
  USERPROFILE: home,
});
function run(bin, args, { home = reader, reject } = {}) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: tmp,
    env: environment(home),
    encoding: 'utf8',
    timeout: 30000,
  });
  if (result.error) throw result.error;
  if (reject) {
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, reject);
    return;
  }
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}
const guides = {
  'contract-identity': ['contract identity gate', 'embedding-contract'],
  'inventory-barrier': ['inventory barrier gate', 'backfill-reconciliation'],
  'atomic-routing': ['atomic routing gate', 'shadow-routing'],
  'reversible-cutover': ['reversible cutover gate', 'rollback-readiness'],
};

let client;
try {
  for (const dir of [publisher, reader, output, auditDir])
    mkdirSync(dir, { recursive: true });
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
  run(box, ['build', '--config', config], { home: publisher });
  const pins = readJSON(path.join(boxOutput, 'pins.json'));
  assert.deepEqual(Object.keys(pins.scopes), ['skills']);
  const { sha256: byteSha256, stateRoot } = pins.scopes.skills;
  run(
    box,
    ['export', '--config', config, '--out', output, '--license', 'Apache-2.0'],
    { home: publisher }
  );
  const image = path.join(output, 'skills.v5');
  const policy = path.join(output, 'policy.json');
  copyFileSync(path.join(boxOutput, 'policy.json'), policy);
  copyFileSync(
    path.join(boxOutput, 'pins.json'),
    path.join(output, 'pins.json')
  );
  const reportPath = path.join(output, 'export-report.json');
  const report = readJSON(reportPath);
  assert.equal(report.findings.length, 0);
  assert.equal(report.overrides.length, 0);
  assert.deepEqual(
    report.images.map((i) => i.scope),
    ['skills']
  );
  for (const img of report.images) img.path = img.scope + '.v5';
  writeJSON(reportPath, report);
  assert.equal(hash(image), byteSha256);
  run(cli, ['verify', image]);
  if (!record) {
    assert.equal(hash(path.join(committed, 'skills.v5')), byteSha256);
    const savedPins = readJSON(path.join(committed, 'pins.json'));
    // Box records wall clock build timestamps; compare every other pin field.
    delete savedPins.scopes.skills.builtAt;
    const freshPins = structuredClone(pins);
    delete freshPins.scopes.skills.builtAt;
    assert.deepEqual(savedPins, freshPins);
    assert.deepEqual(
      readJSON(path.join(committed, 'policy.json')),
      readJSON(policy)
    );
    assert.deepEqual(
      readJSON(path.join(committed, 'export-report.json')),
      report
    );
    const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
    assert.ok(readme.includes(byteSha256) && readme.includes(stateRoot));
  }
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
    'cutover-reviewer',
    '--audit-dir',
    auditDir,
  ]);
  client = new Client({ name: 'embedding-cutover-reviewer', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [mcp, '--config', mountConfig],
      cwd: reader,
      env: environment(reader),
      stderr: 'inherit',
    })
  );
  const evidence = {};
  for (const [gate, [query, skill]] of Object.entries(guides)) {
    const response = await client.callTool({
      name: 'knolo_search',
      arguments: { query, imageIds: ['skills'], limit: 5 },
    });
    assert.ok(!response.isError, JSON.stringify(response));
    const result = response.structuredContent;
    const hit = result.hits.find((h) => JSON.stringify(h).includes(skill));
    assert.ok(hit, JSON.stringify(result));
    const receiptId = result.receipts[0].receiptId;
    assert.match(receiptId, /^qr_/);
    const bundle = path.join(output, gate + '.receipt.json');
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
    const check = JSON.parse(
      run(cli, ['receipt', 'verify', bundle, '--pack', image])
    );
    assert.equal(check.ok, true);
    assert.equal(check.redactedCaller, true);
    assert.equal(check.byteSha256, byteSha256);
    assert.equal(check.stateRoot, stateRoot);
    const cited = JSON.parse(
      run(cli, ['receipt', 'cite', bundle, '--pack', image])
    );
    assert.equal(cited.version, 'knolo-verified-answer-v1');
    assert.deepEqual(cited.pack, { byteSha256, stateRoot });
    assert.ok(
      readJSON(bundle).receipt.returned.some(
        (row) =>
          row.objectId === hit.objectId &&
          row.start === hit.start &&
          row.end === hit.end
      )
    );
    writeJSON(path.join(output, gate + '.verify.json'), check);
    writeJSON(path.join(output, gate + '.cite.json'), cited);
    evidence[gate] = {
      query,
      skill,
      objectId: hit.objectId,
      start: hit.start,
      end: hit.end,
    };
    if (!record) {
      const saved = path.join(committed, gate + '.receipt.json');
      assert.ok(
        readJSON(saved).receipt.returned.some(
          (row) =>
            row.objectId === hit.objectId &&
            row.start === hit.start &&
            row.end === hit.end
        )
      );
      assert.deepEqual(
        JSON.parse(run(cli, ['receipt', 'verify', saved, '--pack', image])),
        readJSON(path.join(committed, gate + '.verify.json'))
      );
      assert.deepEqual(
        JSON.parse(run(cli, ['receipt', 'cite', saved, '--pack', image])),
        readJSON(path.join(committed, gate + '.cite.json'))
      );
    }
  }
  const tampered = path.join(tmp, 'tampered.v5');
  const corrupt = readFileSync(image);
  corrupt[corrupt.length - 1] ^= 1;
  writeFileSync(tampered, corrupt);
  const firstReceipt = path.join(output, 'contract-identity.receipt.json');
  run(cli, ['receipt', 'verify', firstReceipt, '--pack', tampered], {
    reject: /pack byte digest mismatch/i,
  });
  const altered = readJSON(firstReceipt);
  altered.receipt.queryResult.plan.textQuery.terms[0].text = 'wrong-term';
  const badReceipt = path.join(tmp, 'tampered.json');
  writeJSON(badReceipt, altered);
  run(cli, ['receipt', 'verify', badReceipt, '--pack', image], {
    reject: /mismatch/i,
  });
  const summary = scenarios().map(({ name, manifest, gates, status }) => {
    const result = assess(manifest);
    assert.equal(result.status, status);
    assert.deepEqual(
      [...new Set(result.blockers.map((b) => b.gate))].sort(),
      [...gates].sort()
    );
    return { name, ...result, help: gates.map((gate) => evidence[gate]) };
  });
  writeJSON(path.join(output, 'scenario-results.json'), summary);
  if (record) {
    const names = [
      'skills.v5',
      'policy.json',
      'pins.json',
      'export-report.json',
      'scenario-results.json',
      ...Object.keys(guides).flatMap((g) => [
        g + '.receipt.json',
        g + '.verify.json',
        g + '.cite.json',
      ]),
    ];
    for (const name of names)
      copyFileSync(path.join(output, name), path.join(committed, name));
  } else
    assert.deepEqual(
      summary,
      readJSON(path.join(committed, 'scenario-results.json'))
    );
  console.log(
    'Verified ' +
      summary.length +
      ' scenarios, 4 live and pinned redacted receipt/citation pairs, byte reproducibility, corrupt image and corrupt receipt rejection.'
  );
  console.log(byteSha256, stateRoot);
} finally {
  if (client) await client.close();
  rmSync(tmp, { recursive: true, force: true });
}
