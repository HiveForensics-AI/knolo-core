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
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const exportReportPath = path.join(verifyDir, 'export-report.json');
const receiptPath = path.join(verifyDir, 'search.receipt.json');
const citePath = path.join(verifyDir, 'search.cite.json');

const EXPECTED_SKILLS = [
  'zip-slip-path-traversal',
  'zip-bomb-and-entry-limits',
  'xml-xxe-and-entity-expansion',
  'epub-svg-sanitization',
  'spreadsheet-xml-cell-safety',
  'polyglot-and-safe-extraction',
];

function runCli(args, cwd = repo) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

async function withMcpClient(configPath, fn) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });
  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
      else entry.resolve(msg.result);
    }
  });
  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method} (stderr: ${stderr})`));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }
  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'archive-xml-pack-test', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    return await fn(request);
  } finally {
    rl.close();
    child.kill();
  }
}

function parseToolPayload(result) {
  if (result.structuredContent) return result.structuredContent;
  const text =
    (result.content || []).find((part) => part.type === 'text')?.text || '';
  return JSON.parse(text);
}

test('pack defines all six Apache-2.0 skills and license file', () => {
  assert.equal(existsSync(path.join(here, 'LICENSE')), true);
  assert.equal(existsSync(path.join(here, 'README.md')), true);
  for (const slug of EXPECTED_SKILLS) {
    const file = path.join(here, 'skills', slug, 'SKILL.md');
    assert.equal(existsSync(file), true, `missing ${slug}/SKILL.md`);
    const body = readFileSync(file, 'utf8');
    assert.match(body, /^# /m, `${slug} needs a top-level heading`);
    assert.match(body, /## Hazard\b/, `${slug} needs a Hazard section`);
    assert.match(body, /## Checklist\b/, `${slug} needs a Checklist section`);
  }
});

test('committed skills.v5 matches pins.json, export-report.json, and knolo verify', () => {
  const bytes = readFileSync(imagePath);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const report = JSON.parse(readFileSync(exportReportPath, 'utf8'));

  assert.equal(sha256, pins.scopes.skills.sha256);
  assert.equal(report.ok, true);
  assert.equal(report.license, 'Apache-2.0');
  assert.deepEqual(report.findings, []);
  assert.equal(report.images[0].sha256, sha256);
  assert.equal(report.images[0].stateRoot, pins.scopes.skills.stateRoot);

  const verified = runCli(['verify', imagePath]);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
});

test('policy allows box:reader and denies unprivileged principals', async () => {
  const core = await import(
    pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
  );
  const image = core.mountKnowledgeImageV5(readFileSync(imagePath));
  const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
  const result = core.queryKnowledgeImageV5(
    image,
    'FROM chunk SEARCH "Zip Slip" LIMIT 3'
  );
  const allowed = core.evaluateKnowledgeQueryPolicyV5(
    image,
    result,
    policy,
    'box:reader',
    'query'
  );
  const denied = core.evaluateKnowledgeQueryPolicyV5(
    image,
    result,
    policy,
    'box:stranger',
    'query'
  );
  assert.ok(allowed.allowedHits.length > 0);
  assert.equal(denied.allowedHits.length, 0);
  assert.ok(denied.deniedCount > 0 || denied.decision === 'deny');
});

test('offline @knolo/mcp mounts pinned image and serves status, verify, search, and get', async () => {
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-archive-mcp-'));
  try {
    const auditDir = path.join(tmp, 'audit');
    mkdirSync(auditDir, { recursive: true });
    const configPath = path.join(tmp, 'knolo-mcp.json');
    writeFileSync(
      configPath,
      JSON.stringify(
        {
          agentId: 'pack-reader',
          auditDir,
          mounts: [
            {
              id: 'skills',
              path: imagePath,
              sha256: pins.scopes.skills.sha256,
              stateRoot: pins.scopes.skills.stateRoot,
              policyPath,
              agents: ['pack-reader'],
              principal: 'box:reader',
            },
          ],
        },
        null,
        2
      )
    );

    await withMcpClient(configPath, async (request) => {
      const status = await request('tools/call', {
        name: 'knolo_status',
        arguments: {},
      });
      assert.equal(Boolean(status.isError), false, JSON.stringify(status));

      const verify = await request('tools/call', {
        name: 'knolo_verify',
        arguments: { imageId: 'skills' },
      });
      assert.equal(Boolean(verify.isError), false, JSON.stringify(verify));
      const verifyPayload = parseToolPayload(verify);
      assert.equal(verifyPayload.results?.[0]?.valid, true);
      assert.equal(
        verifyPayload.results?.[0]?.byteSha256,
        pins.scopes.skills.sha256
      );
      assert.equal(
        verifyPayload.results?.[0]?.stateRoot,
        pins.scopes.skills.stateRoot
      );

      const search = await request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'XXE DOCTYPE', limit: 3 },
      });
      assert.equal(Boolean(search.isError), false, JSON.stringify(search));
      const searchPayload = parseToolPayload(search);
      assert.ok((searchPayload.hits || []).length > 0);
      const receiptId =
        searchPayload.receipts?.[0]?.receiptId ||
        searchPayload.hits?.[0]?.receiptId;
      assert.match(receiptId, /^qr_[0-9a-f]{24}$/);

      const firstHit = searchPayload.hits[0];
      const got = await request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: 'skills',
          objectId: firstHit.objectId,
          stateRoot: pins.scopes.skills.stateRoot,
        },
      });
      assert.equal(Boolean(got.isError), false, JSON.stringify(got));
      const gotPayload = parseToolPayload(got);
      assert.ok(String(gotPayload.content || '').length > 0);
      assert.equal(gotPayload.stateRoot, pins.scopes.skills.stateRoot);
    });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('committed receipt verifies, cites accurately, and rejects tampered image/bundle/policy', () => {
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const expectedCite = JSON.parse(readFileSync(citePath, 'utf8'));
  const bundle = JSON.parse(readFileSync(receiptPath, 'utf8'));
  assert.equal(bundle.redacted?.caller, true);
  assert.equal('caller' in bundle.receipt, false);

  const verified = runCli(['receipt', 'verify', receiptPath, '--pack', imagePath]);
  assert.equal(verified.status, 0, verified.stderr);
  const report = JSON.parse(verified.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.version, 'knolo-receipt-bundle-v1');
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.redactedCaller, true);
  assert.equal(report.decision, 'allow');
  assert.equal(report.byteSha256, pins.scopes.skills.sha256);
  assert.equal(report.stateRoot, pins.scopes.skills.stateRoot);

  const cited = runCli(['receipt', 'cite', receiptPath, '--pack', imagePath]);
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.deepEqual(citeReport, expectedCite);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-archive-tamper-'));
  try {
    // 1. Flip one byte in a copy of skills.v5
    const tamperedImage = path.join(tmp, 'skills-tampered.v5');
    const copy = Buffer.from(readFileSync(imagePath));
    copy[copy.length - 1] ^= 0x01;
    writeFileSync(tamperedImage, copy);
    const badImg = runCli([
      'receipt',
      'verify',
      receiptPath,
      '--pack',
      tamperedImage,
    ]);
    assert.notEqual(badImg.status, 0);
    assert.match(badImg.stderr, /digest mismatch|verify/i);

    // 2. Mutate replayed query plan term
    const tamperedPlan = path.join(tmp, 'plan-tampered.receipt.json');
    const planObj = JSON.parse(readFileSync(receiptPath, 'utf8'));
    planObj.receipt.queryResult.plan.terms = ['nonexistentterm'];
    writeFileSync(tamperedPlan, JSON.stringify(planObj, null, 2));
    assert.notEqual(
      runCli(['receipt', 'verify', tamperedPlan, '--pack', imagePath]).status,
      0
    );

    // 3. Mutate embedded policy
    const tamperedPolicy = path.join(tmp, 'policy-tampered.receipt.json');
    const policyObj = JSON.parse(readFileSync(receiptPath, 'utf8'));
    policyObj.policy.default = 'allow';
    writeFileSync(tamperedPolicy, JSON.stringify(policyObj, null, 2));
    assert.notEqual(
      runCli(['receipt', 'verify', tamperedPolicy, '--pack', imagePath]).status,
      0
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('check-entry.mjs enforces archive, XML, SVG, and spreadsheet safety rules', async () => {
  const {
    checkArchiveEntry,
    checkArchiveBudget,
    checkXmlPreflight,
    checkSvgOrHtmlFragment,
    checkSpreadsheetCell,
  } = await import(pathToFileURL(path.join(here, 'check-entry.mjs')).href);

  // Archive entry path traversal & prefix confusion
  assert.equal(checkArchiveEntry('/tmp/out', 'docs/readme.md').ok, true);
  assert.equal(checkArchiveEntry('/tmp/out', '../escape.txt').ok, false);
  assert.equal(checkArchiveEntry('/tmp/out', '/etc/passwd').ok, false);
  assert.equal(checkArchiveEntry('/tmp/out', 'a\\..\\..\\b.txt').ok, false);
  assert.equal(checkArchiveEntry('/tmp/out', 'C:/Windows/win.ini').ok, false);
  assert.equal(checkArchiveEntry('/tmp/out', 'safe\0.txt').ok, false);
  assert.equal(
    checkArchiveEntry('/tmp/out', 'link', { entryType: 'symlink' }).ok,
    false
  );
  // Sibling prefix confusion (/tmp/out vs /tmp/out2)
  assert.equal(checkArchiveEntry('/tmp/out', '../out2/evil.txt').ok, false);

  // Decompression ratio & cumulative budget
  assert.equal(
    checkArchiveBudget({
      compressedBytes: 1024,
      uncompressedBytes: 8192,
      totalUncompressedBytes: 8192,
      entryCount: 1,
      depth: 1,
    }).ok,
    true
  );
  assert.equal(
    checkArchiveBudget({
      compressedBytes: 100,
      uncompressedBytes: 1_000_000,
      totalUncompressedBytes: 1_000_000,
      entryCount: 1,
      depth: 1,
    }).ok,
    false
  );
  assert.equal(
    checkArchiveBudget({
      compressedBytes: 100,
      uncompressedBytes: 200,
      totalUncompressedBytes: 200,
      entryCount: 1,
      depth: 5,
    }).ok,
    false
  );
  for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(
      checkArchiveBudget({
        compressedBytes: bad,
        uncompressedBytes: 200,
        totalUncompressedBytes: 200,
        entryCount: 1,
        depth: 1,
      }).ok,
      false
    );
    assert.equal(
      checkArchiveBudget({
        compressedBytes: 100,
        uncompressedBytes: bad,
        totalUncompressedBytes: 200,
        entryCount: 1,
        depth: 1,
      }).ok,
      false
    );
    assert.equal(
      checkArchiveBudget({
        compressedBytes: 100,
        uncompressedBytes: 200,
        totalUncompressedBytes: bad,
        entryCount: 1,
        depth: 1,
      }).ok,
      false
    );
    assert.equal(
      checkArchiveBudget({
        compressedBytes: 100,
        uncompressedBytes: 200,
        totalUncompressedBytes: 200,
        entryCount: bad,
        depth: 1,
      }).ok,
      false
    );
    assert.equal(
      checkArchiveBudget({
        compressedBytes: 100,
        uncompressedBytes: 200,
        totalUncompressedBytes: 200,
        entryCount: 1,
        depth: bad,
      }).ok,
      false
    );
  }

  // XML XXE / DTD / entity expansion
  assert.equal(
    checkXmlPreflight('<root><item>safe</item></root>').ok,
    true
  );
  assert.equal(
    checkXmlPreflight(
      '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><foo>&xxe;</foo>'
    ).ok,
    false
  );
  assert.equal(
    checkXmlPreflight('<!DOCTYPE lolz [<!ENTITY lol "lol">]><lolz/>').ok,
    false
  );
  assert.equal(
    checkXmlPreflight(
      '<doc xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://example.invalid/x.xsd"/>'
    ).ok,
    false
  );

  // SVG / HTML active content
  assert.equal(checkSvgOrHtmlFragment('<p>Plain text</p>').ok, true);
  assert.equal(
    checkSvgOrHtmlFragment('<svg><script>alert(1)</script></svg>').ok,
    false
  );
  assert.equal(
    checkSvgOrHtmlFragment('<svg><foreignObject><div/></foreignObject></svg>')
      .ok,
    false
  );
  assert.equal(
    checkSvgOrHtmlFragment('<a href="javascript:alert(1)">click</a>').ok,
    false
  );
  assert.equal(
    checkSvgOrHtmlFragment('<img src="x" onerror="alert(1)">').ok,
    false
  );
  assert.equal(checkSvgOrHtmlFragment('&#x110000;').ok, false);
  assert.equal(checkSvgOrHtmlFragment('&#99999999;').ok, false);
  assert.equal(
    checkSvgOrHtmlFragment('<a href="&#x6a;avascript:alert(1)">x</a>').ok,
    false
  );

  // Spreadsheet formula injection
  assert.equal(checkSpreadsheetCell('Revenue').ok, true);
  assert.equal(checkSpreadsheetCell('=CMD|"/C calc"!A0').ok, false);
  assert.equal(checkSpreadsheetCell('+1+1').ok, false);
  assert.equal(checkSpreadsheetCell('@SUM(A1:A2)').ok, false);
  assert.equal(checkSpreadsheetCell('\t=1+1').ok, false);
  assert.equal(checkSpreadsheetCell('=HYPERLINK("https://example.invalid")').ok, false);
});
