// Exercise the committed clinic starter image through local MCP stdio, then
// export, verify, cite, tamper-check, and run the fixed question set.
// Usage: node examples/clinic-starter-pack/verify.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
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

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const questionsPath = path.join(here, 'questions.json');
const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);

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
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
const questions = JSON.parse(readFileSync(questionsPath, 'utf8'));
const stateRoot = pins.scopes.skills.stateRoot;
const image = core.mountKnowledgeImageV5(bytes);
const pathById = new Map(
  image.objects.map((object) => [object.id, object.meta?.path])
);

assert.equal(questions.version, 'knolo-eval-questions-v1');
assert.ok(questions.questions.some((item) => item.abstain === true));
assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/);
assert.ok(
  readme.includes(byteSha256),
  'README documents the current image sha256'
);
assert.ok(readme.includes(stateRoot), 'README documents the current stateRoot');
assert.ok(
  existsSync(mcpBin),
  'build @knolo/mcp before running this verification'
);

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-clinic-starter-verify-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
writeFileSync(
  configPath,
  `${JSON.stringify(
    {
      agentId: 'clinic-starter-review',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: imagePath,
          sha256: byteSha256,
          stateRoot,
          policyPath,
          agents: ['clinic-starter-review'],
          principal: 'box:reader',
        },
      ],
    },
    null,
    2
  )}\n`
);
mkdirSync(auditDir, { recursive: true });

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
    clientInfo: { name: 'clinic-starter-pack', version: '1.0.0' },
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
    arguments: { query: 'cancellation notice period', limit: 5 },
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
  assert.equal(rawReceipt.byteSha256, byteSha256);
  assert.equal(rawReceipt.stateRoot, stateRoot);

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
  writeFileSync(
    path.join(tmp, 'search.verify.json'),
    `${JSON.stringify(verifyReport, null, 2)}\n`
  );

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  writeFileSync(
    path.join(tmp, 'search.cite.json'),
    `${JSON.stringify(citeReport, null, 2)}\n`
  );

  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.pack.byteSha256 = '0'.repeat(64);
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  writeFileSync(
    path.join(tmp, 'search.verify-tampered.json'),
    `${JSON.stringify({ ok: false, exitCode: tampered.status, error: (tampered.stderr || '').trim() }, null, 2)}\n`
  );

  for (const item of questions.questions) {
    const result = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: item.question, limit: 5 },
    });
    assert.ok(!result.isError, JSON.stringify(result));
    const payload = parseToolResult(result);
    if (item.abstain) {
      assert.equal(payload.hits.length, 0, `${item.id} should abstain`);
      continue;
    }
    assert.ok(payload.hits.length > 0, `${item.id} should return a hit`);
    const sources = payload.hits.map((hit) => pathById.get(hit.objectId));
    for (const expected of item.expectedSources ?? []) {
      assert.ok(
        sources.includes(expected),
        `${item.id} should cite ${expected}, got ${sources.join(', ')}`
      );
    }
  }

  const sampleReceipt = path.join(verifyDir, 'search.receipt.json');
  if (!existsSync(sampleReceipt)) {
    writeFileSync(sampleReceipt, readFileSync(bundleOut));
    writeFileSync(
      path.join(verifyDir, 'search.verify.json'),
      `${JSON.stringify(verifyReport, null, 2)}\n`
    );
    writeFileSync(
      path.join(verifyDir, 'search.cite.json'),
      `${JSON.stringify(citeReport, null, 2)}\n`
    );
    writeFileSync(
      path.join(verifyDir, 'search.verify-tampered.json'),
      `${JSON.stringify({ ok: false, exitCode: tampered.status, error: (tampered.stderr || '').trim() }, null, 2)}\n`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        query: 'cancellation notice period',
        receiptId,
        byteSha256,
        stateRoot,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
        questions: questions.questions.length,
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
