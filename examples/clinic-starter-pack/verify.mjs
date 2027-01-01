// Verify local MCP search results, source spans, and portable receipts.
// Usage: node examples/clinic-starter-pack/verify.mjs [--capture-samples]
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
const cases = JSON.parse(
  readFileSync(path.join(verifyDir, 'questions.json'), 'utf8')
);
const captureSamples = process.argv.includes('--capture-samples');
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
const stateRoot = pins.scopes.skills.stateRoot;

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/);
assert.ok(
  readme.includes(byteSha256),
  'README records the current image sha256'
);
assert.ok(readme.includes(stateRoot), 'README records the current stateRoot');
assert.ok(existsSync(mcpBin), 'build @knolo/mcp before verification');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-clinic-verify-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'clinic-reader',
  auditDir,
  mounts: [
    {
      id: 'skills',
      path: imagePath,
      sha256: byteSha256,
      stateRoot,
      policyPath,
      agents: ['clinic-reader'],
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

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = result.structuredContent ?? JSON.parse(text);
  assert.equal(typeof payload, 'object');
  return payload;
}

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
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

  const observed = [];
  let sampleArtifacts;
  for (const testCase of cases) {
    const response = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: testCase.question, limit: 5 },
    });
    assert.ok(!response.isError, JSON.stringify(response));
    const search = parseToolResult(response);
    const receiptId = search.receipts?.[0]?.receiptId;
    assert.match(receiptId ?? '', /^qr_/, `${testCase.id} has a query receipt`);
    const rawReceipt = JSON.parse(
      readFileSync(path.join(auditDir, `${receiptId}.json`), 'utf8')
    );
    assert.equal(rawReceipt.version, 'openclaw-knolo-query-v1');
    assert.equal(rawReceipt.byteSha256, byteSha256);
    assert.equal(rawReceipt.stateRoot, stateRoot);

    if (testCase.outcome === 'abstain') {
      assert.equal(search.hits.length, 0, `${testCase.id} must return no hits`);
      assert.equal(rawReceipt.hitCount, 0);
      assert.deepEqual(rawReceipt.queryResult.hits, []);
      assert.deepEqual(rawReceipt.returned, []);
      observed.push({ id: testCase.id, outcome: 'abstain', hitCount: 0 });
      continue;
    }

    assert.equal(testCase.outcome, 'cite', testCase.id);
    const hit = search.hits.find(
      (candidate) =>
        typeof candidate.excerpt === 'string' &&
        candidate.excerpt.includes(testCase.contains)
    );
    assert.ok(hit, `${testCase.id} retrieves its expected text`);
    const sourceSpans = rawReceipt.returned.filter(
      (span) => span.objectId === hit.objectId
    );
    assert.ok(
      sourceSpans.length > 0,
      `${testCase.id} has a recorded source span`
    );
    let verifiedSpan;
    for (const span of sourceSpans) {
      assert.ok(Number.isInteger(span.start) && Number.isInteger(span.end));
      assert.ok(span.start >= 0 && span.end > span.start);
      const readResult = await request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: 'skills',
          objectId: span.objectId,
          stateRoot,
          start: span.start,
          end: span.end,
        },
      });
      assert.ok(!readResult.isError, JSON.stringify(readResult));
      const source = parseToolResult(readResult);
      assert.equal(source.objectId, span.objectId);
      assert.equal(source.start, span.start);
      assert.equal(source.end, span.end);
      assert.ok(
        source.content.includes(`source: ${testCase.source}`),
        `${testCase.id} source span names ${testCase.source}`
      );
      assert.ok(
        source.content.includes(testCase.contains),
        `${testCase.id} source span contains the expected procedure`
      );
      assert.equal(
        Buffer.byteLength(source.content, 'utf8'),
        span.end - span.start,
        `${testCase.id} span length matches the returned UTF-8 bytes`
      );
      verifiedSpan = { start: span.start, end: span.end };
    }
    observed.push({
      id: testCase.id,
      outcome: 'cite',
      source: testCase.source,
      span: verifiedSpan,
    });

    if (testCase.id === 'cancellation-window') {
      const bundlePath = path.join(tmp, 'search.receipt.json');
      const exported = runCli([
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--redact',
        '--out',
        bundlePath,
      ]);
      assert.equal(exported.status, 0, exported.stderr || exported.stdout);
      const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
      assert.equal(bundle.pack.byteSha256, byteSha256);
      assert.equal(bundle.pack.stateRoot, stateRoot);
      assert.equal(bundle.redacted.caller, true);

      const verified = runCli([
        'receipt',
        'verify',
        bundlePath,
        '--pack',
        imagePath,
      ]);
      assert.equal(verified.status, 0, verified.stderr);
      const verifyReport = JSON.parse(verified.stdout);
      assert.equal(verifyReport.ok, true);
      assert.equal(verifyReport.integrity, 'record-and-replay');
      assert.equal(verifyReport.redactedCaller, true);
      assert.equal(verifyReport.byteSha256, byteSha256);
      assert.equal(verifyReport.stateRoot, stateRoot);

      const cited = runCli([
        'receipt',
        'cite',
        bundlePath,
        '--pack',
        imagePath,
      ]);
      assert.equal(cited.status, 0, cited.stderr);
      const citeReport = JSON.parse(cited.stdout);
      assert.equal(citeReport.version, 'knolo-verified-answer-v1');
      assert.equal(citeReport.pack.byteSha256, byteSha256);
      assert.equal(citeReport.pack.stateRoot, stateRoot);

      const tamperedPath = path.join(tmp, 'tampered.receipt.json');
      const tamperedBundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
      tamperedBundle.pack.byteSha256 = '0'.repeat(64);
      writeFileSync(
        tamperedPath,
        `${JSON.stringify(tamperedBundle, null, 2)}\n`
      );
      const tampered = runCli([
        'receipt',
        'verify',
        tamperedPath,
        '--pack',
        imagePath,
      ]);
      assert.notEqual(tampered.status, 0, 'tampered digest must fail verify');
      assert.match(
        tampered.stderr,
        /receipt bundle pack byte digest mismatch/i
      );

      if (captureSamples) {
        copyFileSync(bundlePath, path.join(verifyDir, 'search.receipt.json'));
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
          `${JSON.stringify(
            {
              ok: false,
              exitCode: tampered.status,
              error: tampered.stderr.trim(),
            },
            null,
            2
          )}\n`
        );
      }
      sampleArtifacts = {
        verifyOk: verifyReport.ok,
        citedPin: citeReport.pack,
        tamperedRejected: tampered.status !== 0,
      };
    }
  }

  assert.ok(sampleArtifacts, 'missing cancellation receipt check');
  assert.ok(observed.some((item) => item.outcome === 'abstain'));
  // A fresh search can pass even when the saved receipt points to an older image.
  for (const action of ['verify', 'cite']) {
    const saved = runCli([
      'receipt',
      action,
      path.join(verifyDir, 'search.receipt.json'),
      '--pack',
      imagePath,
    ]);
    assert.equal(saved.status, 0, saved.stderr);
    const expected = readFileSync(
      path.join(verifyDir, 'search.' + action + '.json'),
      'utf8'
    );
    assert.deepEqual(JSON.parse(saved.stdout), JSON.parse(expected));
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mcpTools: names,
        questions: observed,
        portableReceipt: sampleArtifacts,
        byteSha256,
        stateRoot,
        generatedArtifacts: captureSamples
          ? 'sample receipts updated; per-run files otherwise temporary'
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
