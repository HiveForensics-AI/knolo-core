// Exercise the committed Legal Starter Pack image through the real local MCP server,
// evaluate the fixed question set (including the abstention case), and export,
// verify, cite, and tamper-check the receipt with the CLI.
// Usage: node examples/legal-starter-pack/verify.mjs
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
import { fileURLToPath, pathToFileURL } from 'node:url';

const emitSamples = process.argv.includes('--write-samples');
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const questionsPath = path.join(here, 'questions.json');
const committedReceiptPath = path.join(verifyDir, 'search.receipt.json');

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
const mountedImage = core.mountKnowledgeImageV5(bytes);
const objectPathById = new Map(
  mountedImage.objects.map((obj) => [
    obj.id,
    String(obj.meta?.path ?? '').replaceAll('\\', '/'),
  ])
);
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const questionSpec = JSON.parse(readFileSync(questionsPath, 'utf8'));
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
const stateRoot = pins.scopes.skills.stateRoot;

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/);
if (!emitSamples) {
  assert.ok(
    readme.includes(byteSha256),
    'README documents the current image sha256'
  );
  assert.ok(
    readme.includes(stateRoot),
    'README documents the current stateRoot'
  );
}
assert.ok(
  existsSync(mcpBin),
  'build @knolo/mcp before running this verification'
);
assert.ok(
  Array.isArray(questionSpec.questions) && questionSpec.questions.length >= 2,
  'questions.json defines the fixed question set'
);
assert.ok(
  questionSpec.questions.some((q) => q.expectedAction === 'abstain'),
  'questions.json includes at least one abstention question'
);

if (!emitSamples) {
  assert.ok(
    existsSync(committedReceiptPath),
    'verification/search.receipt.json sample exists'
  );
  const sampleVerified = runCli(
    ['receipt', 'verify', committedReceiptPath, '--pack', imagePath],
    repo
  );
  assert.equal(
    sampleVerified.status,
    0,
    `committed sample receipt must verify: ${sampleVerified.stderr}`
  );
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-legal-starter-verify-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'legal-policy-review',
  auditDir,
  mounts: [
    {
      id: 'skills',
      path: imagePath,
      sha256: byteSha256,
      stateRoot,
      policyPath,
      agents: ['legal-policy-review'],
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
    }, 15000);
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
    clientInfo: { name: 'legal-starter-pack-verifier', version: '1.0.0' },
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

  let primaryReceiptId = null;
  const questionResults = [];

  for (const item of questionSpec.questions) {
    const searchResult = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: item.query, limit: 5 },
    });
    assert.ok(!searchResult.isError, JSON.stringify(searchResult));
    const search = parseToolResult(searchResult);
    const hits = Array.isArray(search.hits) ? search.hits : [];
    const receiptId =
      search.receipts?.[0]?.receiptId ?? hits[0]?.receiptId ?? null;
    assert.match(
      receiptId ?? '',
      /^qr_/,
      `MCP search records a query receipt for ${item.id}`
    );

    if (item.expectedAction === 'abstain') {
      assert.equal(
        hits.length,
        0,
        `Out-of-scope question ${item.id} must return 0 hits so the host abstains`
      );
      assert.equal(
        search.receipts?.[0]?.match,
        'none',
        `Out-of-scope question ${item.id} must report match=none`
      );
      questionResults.push({
        id: item.id,
        action: 'abstain',
        hitCount: 0,
        receiptId,
      });
      continue;
    }

    assert.ok(
      hits.length > 0,
      `In-scope question ${item.id} must return at least one cited hit`
    );
    const normalizedExpected = item.expectedSource.replaceAll('\\', '/');
    const matchedHit = hits.find((hit) => {
      const sourcePath = objectPathById.get(hit.objectId) ?? '';
      return sourcePath.endsWith(normalizedExpected);
    });
    assert.ok(
      matchedHit,
      `Expected ${item.id} to cite ${normalizedExpected}, got ${JSON.stringify(
        hits.map((h) => objectPathById.get(h.objectId) ?? h.objectId)
      )}`
    );
    if (item.expectedPhrase) {
      const combinedText = hits
        .map((h) => String(h.excerpt ?? h.text ?? ''))
        .join('\n')
        .toLowerCase();
      assert.ok(
        combinedText.includes(item.expectedPhrase.toLowerCase()),
        `Expected ${item.id} excerpts to contain "${item.expectedPhrase}"`
      );
    }
    if (!primaryReceiptId) primaryReceiptId = receiptId;
    questionResults.push({
      id: item.id,
      action: 'cite',
      citedSource: normalizedExpected,
      hitCount: hits.length,
      receiptId,
    });
  }

  assert.ok(primaryReceiptId, 'Recorded primary in-scope receipt id');
  const rawReceipt = JSON.parse(
    readFileSync(path.join(auditDir, `${primaryReceiptId}.json`), 'utf8')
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

  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      primaryReceiptId,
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
  assert.equal(verifyReport.byteSha256, byteSha256);
  assert.equal(verifyReport.stateRoot, stateRoot);

  const verifyJsonOut = path.join(tmp, 'search.verify.json');
  writeFileSync(verifyJsonOut, `${JSON.stringify(verifyReport, null, 2)}\n`);

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, stateRoot);

  const citeJsonOut = path.join(tmp, 'search.cite.json');
  writeFileSync(citeJsonOut, `${JSON.stringify(citeReport, null, 2)}\n`);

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
  const tamperedReportOut = path.join(tmp, 'search.verify-tampered.json');
  writeFileSync(
    tamperedReportOut,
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

  if (emitSamples) {
    copyFileSync(bundleOut, path.join(verifyDir, 'search.receipt.json'));
    copyFileSync(verifyJsonOut, path.join(verifyDir, 'search.verify.json'));
    copyFileSync(citeJsonOut, path.join(verifyDir, 'search.cite.json'));
    copyFileSync(
      tamperedReportOut,
      path.join(verifyDir, 'search.verify-tampered.json')
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mcpTools: names,
        evaluatedQuestions: questionResults,
        primaryReceiptId,
        byteSha256,
        stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
        tamperFailure: tampered.stderr.trim(),
        generatedArtifacts: emitSamples
          ? 'verification sample artifacts updated'
          : 'temporary directory only',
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
