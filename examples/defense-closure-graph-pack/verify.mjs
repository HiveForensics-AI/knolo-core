// Exercise the committed image through the real local MCP server, then export,
// verify, cite, and tamper-check the receipt with the CLI.
// Usage: node examples/defense-closure-graph-pack/verify.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = result.structuredContent ?? JSON.parse(text);
  assert.equal(typeof payload, 'object');
  return payload;
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
const stateRoot = pins.scopes.skills.stateRoot;

// Field-whitelist gate: the pinned snapshot must carry exactly the
// whitelisted fields recorded in the manifest, at the pinned counts, with
// no contact data and no credential pattern anywhere in the snapshot.
const manifest = JSON.parse(
  readFileSync(path.join(here, 'data/manifest.json'), 'utf8')
);
const snapshotBytes = readFileSync(
  path.join(here, 'data/defense-closure-snapshot.json')
);
assert.equal(
  createHash('sha256').update(snapshotBytes).digest('hex'),
  manifest.snapshotSha256,
  'snapshot JSON matches manifest pin'
);
const snapshotText = snapshotBytes.toString('utf8');
const snapshot = JSON.parse(snapshotText);
assert.equal(
  Object.keys(snapshot.techniques).length,
  manifest.stats.techniques,
  'technique count matches manifest'
);
assert.equal(
  Object.keys(snapshot.countermeasures).length,
  manifest.stats.countermeasures,
  'countermeasure count matches manifest'
);
assert.equal(
  Object.keys(snapshot.controls).length,
  manifest.stats.nistControlsMapped,
  'mapped control count matches manifest'
);
for (const [id, technique] of Object.entries(snapshot.techniques)) {
  assert.deepEqual(
    Object.keys(technique).sort(),
    [...manifest.techniqueFields].sort(),
    `${id} carries exactly the whitelisted fields`
  );
  for (const cve of technique.kevCves) {
    assert.match(cve, /^CVE-[0-9]{4}-[0-9]{4,19}$/);
  }
  // Closure integrity: every defense/control edge target resolves.
  for (const cm of technique.d3fend) {
    assert.ok(snapshot.countermeasures[cm], `${id} -> ${cm} resolves`);
  }
  for (const ctl of technique.nistControls) {
    assert.ok(snapshot.controls[ctl], `${id} -> ${ctl} resolves`);
  }
  assert.equal(technique.closure.countermeasures, technique.d3fend.length);
  assert.equal(technique.closure.controls, technique.nistControls.length);
  assert.equal(technique.closure.kevCves, technique.kevCves.length);
}
assert.ok(
  !/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(snapshotText),
  'no email/contact address in snapshot'
);
assert.ok(
  !/BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}/.test(
    snapshotText
  ),
  'no credential pattern in snapshot'
);

// Mapping counts are unique edges, not source rows: the CTID files carry
// duplicate rows (and, for NIST, non_mappable records that are not
// mappings at all), so row counts overstate the graph.
assert.equal(
  snapshot.stats.kevMappings,
  Object.values(snapshot.kevCveTechniques).reduce(
    (sum, tids) => sum + new Set(tids).size,
    0
  ),
  'kevMappings counts unique CVE->technique edges'
);
assert.equal(
  snapshot.stats.nistMappings,
  Object.values(snapshot.controls).reduce(
    (sum, control) => sum + new Set(control.techniques).size,
    0
  ),
  'nistMappings counts unique control->technique edges'
);
assert.equal(snapshot.stats.kevMappings, manifest.stats.kevMappings);
assert.equal(snapshot.stats.nistMappings, manifest.stats.nistMappings);
// Every mapped control resolves to its OSCAL catalog name and family
// (AC-02 in CTID is ac-2 in OSCAL; the join must normalize zero-padding).
for (const [id, control] of Object.entries(snapshot.controls)) {
  assert.ok(control.name, `${id} carries its catalog name`);
  assert.ok(control.family, `${id} carries its catalog family`);
}

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/);
assert.ok(
  readme.includes(byteSha256),
  'README documents the current image sha256'
);
assert.ok(readme.includes(stateRoot), 'README documents the current stateRoot');

// ATLAS case studies are cited in the overview, so every case-study ID
// must actually be present in the packed image.
const coreUrl = new URL('../../packages/core/dist/index.js', import.meta.url);
const core = await import(coreUrl);
const image = core.mountKnowledgeImageV5(bytes);
const imageText = image.objects
  .filter((object) => object.kind === 'chunk')
  .map((object) => Buffer.from(object.bytes).toString('utf8'))
  .join('\n');
for (const id of Object.keys(snapshot.atlas['case-studies'] ?? {})) {
  assert.ok(imageText.includes(id), `ATLAS case study ${id} is in the image`);
}
assert.ok(
  existsSync(mcpBin),
  'build @knolo/mcp before running this verification'
);

const tmp = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-defense-closure-verify-')
);
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'defense-closure-review',
  auditDir,
  mounts: [
    {
      id: 'skills',
      path: imagePath,
      sha256: byteSha256,
      stateRoot,
      policyPath,
      agents: ['defense-closure-review'],
      principal: 'box:reader',
    },
  ],
};
mkdirSync(auditDir, { recursive: true });
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
  cwd: repo,
  stdio: ['pipe', 'pipe', 'pipe'],
});
const pending = new Map();
let nextId = 1;
let stderr = '';
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});
const rl = readline.createInterface({
  input: child.stdout,
  crlfDelay: Infinity,
});
rl.on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  clearTimeout(entry.timer);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for MCP ${method}\n${stderr}`));
    }, 120000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
}

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'defense-closure-graph-pack', version: '1.0.0' },
  });
  notify('notifications/initialized');
  const listed = await request('tools/list');
  const names = (listed.tools ?? []).map((tool) => tool.name).sort();
  for (const name of [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]) {
    assert.ok(names.includes(name), `MCP server exposes ${name}`);
  }

  const searchResult = await request('tools/call', {
    name: 'knolo_search',
    arguments: {
      query:
        'Exploit Public-Facing Application T1190 countermeasure D3FEND NIST control known exploited',
      limit: 5,
    },
  });
  assert.ok(!searchResult.isError, JSON.stringify(searchResult));
  const search = parseToolResult(searchResult);
  assert.ok(
    Array.isArray(search.hits) && search.hits.length > 0,
    'MCP search returns a hit'
  );
  const receiptId =
    search.receipts?.[0]?.receiptId ?? search.hits[0]?.receiptId;
  assert.match(receiptId ?? '', /^qr_/, 'MCP search returns a real receipt id');
  const rawReceipt = JSON.parse(
    readFileSync(path.join(auditDir, `${receiptId}.json`), 'utf8')
  );
  assert.equal(rawReceipt.version, 'openclaw-knolo-query-v1');

  assert.equal(
    rawReceipt.byteSha256,
    byteSha256,
    'live MCP receipt uses pinned image bytes'
  );
  assert.equal(
    rawReceipt.stateRoot,
    stateRoot,
    'live MCP receipt uses pinned stateRoot'
  );

  // Keep every per-run receipt/report in the OS temp directory so CI never dirties
  // the checkout with a freshly minted receipt id or timestamp.
  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      bundleOut,
    ],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);

  const verified = runCli(
    ['receipt', 'verify', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);
  assert.equal(
    verifyReport.byteSha256,
    byteSha256,
    'verified receipt uses pinned bytes'
  );
  assert.equal(
    verifyReport.stateRoot,
    stateRoot,
    'verified receipt uses pinned stateRoot'
  );
  const sampleDir =
    process.env.KNOLO_DEFENSE_CLOSURE_WRITE_SAMPLES === '1' ? verifyDir : tmp;
  copyFileSync(bundleOut, path.join(sampleDir, 'search.receipt.json'));
  writeFileSync(
    path.join(sampleDir, 'search.verify.json'),
    `${JSON.stringify(verifyReport, null, 2)}\n`
  );

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, stateRoot);
  writeFileSync(
    path.join(sampleDir, 'search.cite.json'),
    `${JSON.stringify(citeReport, null, 2)}\n`
  );

  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.pack.byteSha256 = '0'.repeat(64);
  assert.notEqual(tamperedBundle.pack.byteSha256, byteSha256);
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  assert.match(
    tampered.stderr,
    /receipt bundle pack byte digest mismatch/i,
    'tampered pack digest must fail the integrity check'
  );
  writeFileSync(
    path.join(sampleDir, 'search.verify-tampered.json'),
    `${JSON.stringify(
      {
        ok: false,
        exitCode: tampered.status,
        error: (tampered.stderr || '').trim(),
      },
      null,
      2
    )}\n`
  );

  // One flipped byte in a copy of the image must fail closed.
  const flipped = Buffer.from(bytes);
  flipped[Math.floor(flipped.length / 2)] ^= 0xff;
  const flippedPath = path.join(tmp, 'flipped.v5');
  writeFileSync(flippedPath, flipped);
  const flippedVerify = runCli(['verify', flippedPath], repo);
  assert.notEqual(
    flippedVerify.status,
    0,
    'one-byte image tamper must fail verify'
  );
  const flippedReceipt = runCli(
    ['receipt', 'verify', bundleOut, '--pack', flippedPath],
    repo
  );
  assert.notEqual(
    flippedReceipt.status,
    0,
    'receipt must not verify against tampered pack'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        query:
          'Exploit Public-Facing Application T1190 countermeasure D3FEND NIST control known exploited',
        mcpTools: names,
        hitCount: search.hits.length,
        receiptId,
        byteSha256,
        stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
        tamperFailure: tampered.stderr.trim(),
        oneByteImageTamperRejected: flippedVerify.status !== 0,
        fieldWhitelistOk: true,
        generatedArtifacts: 'temporary directory only',
      },
      null,
      2
    )
  );
} finally {
  for (const entry of pending.values()) clearTimeout(entry.timer);
  rl.close();
  child.kill();
  rmSync(tmp, { recursive: true, force: true });
}
