// Verify the pinned Webhook Delivery Security Pack end-to-end:
// 1. Check SHA-256, stateRoot, and V5 integrity against verification/pins.json.
// 2. Run the JavaScript in the packed notes against good and hostile inputs.
// 3. Mount verification/skills.v5 over @knolo/mcp stdio, call knolo_search,
//    export a caller-redacted knolo-receipt-bundle-v1 via `knolo receipt export`,
//    verify it with `knolo receipt verify`, cite it with `knolo receipt cite`,
//    and confirm a tampered bundle fails verification.
// 4. Re-verify the committed verification/search.receipt.json (unless --write-fixtures).
//
// Usage:
//   node examples/webhook-delivery-security-pack/verify.mjs
//   node examples/webhook-delivery-security-pack/verify.mjs --write-fixtures
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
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

const writeFixtures = process.argv.includes('--write-fixtures');
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

if (!existsSync(mcpBin)) {
  throw new Error(
    'Missing MCP binary. Run npm run build --workspace @knolo/mcp first.'
  );
}

const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

async function queryViaMcp(configPath, query) {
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
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (message.id !== undefined && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
      else entry.resolve(message.result);
    }
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for MCP ${method}\n${stderr}`));
      }, 15_000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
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
      clientInfo: { name: 'webhook-delivery-security-pack', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );

    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 5 },
    });
    assert.notEqual(
      search.isError,
      true,
      `knolo_search failed: ${JSON.stringify(search)}`
    );
    const text =
      (search.content || []).find((part) => part.type === 'text')?.text || '';
    return search.structuredContent || JSON.parse(text);
  } finally {
    rl.close();
    child.kill();
  }
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

// Confirm every skill topic is discoverable in the pack.
const requiredQueries = [
  'timingSafeEqual',
  'isWithinReplayWindow',
  '169.254.169.254',
  'Retry-After',
  'livemode',
];
for (const term of requiredQueries) {
  const result = core.queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH "${term}" LIMIT 3`
  );
  const auth = core.evaluateKnowledgeQueryPolicyV5(
    image,
    result,
    policy,
    'box:reader',
    'query'
  );
  assert.ok(
    auth.allowedHits.length > 0,
    `expected at least one hit for "${term}"`
  );
}

// Collects the JavaScript blocks from the image itself, so that what an agent
// retrieves is what runs here.
async function loadPackedCode(directory) {
  const decoder = new TextDecoder();
  const blocks = image.objects.flatMap((object) =>
    Array.from(
      decoder.decode(object.bytes).matchAll(/^```js\n([\s\S]*?)^```$/gm),
      ([, code]) => code
    )
  );
  // One module can't import the same name twice, so list the imports once.
  const importLine = /^import .*;\n/gm;
  const imports = new Map();
  for (const line of blocks.flatMap((code) => code.match(importLine) ?? [])) {
    const [, names, from] = line.match(/^import (.+) from (.+);\n$/);
    const known = imports.get(from) ?? new Set();
    for (const name of names.replace(/[{}]/g, '').split(',')) {
      known.add(names.startsWith('{') ? name.trim() : `default as ${names}`);
    }
    imports.set(from, known);
  }
  const header = Array.from(
    imports,
    ([from, names]) => `import { ${[...names].join(', ')} } from ${from};\n`
  );
  const file = path.join(directory, 'packed-code.mjs');
  const body = blocks.map((code) => code.replace(importLine, ''));
  writeFileSync(file, [...header, ...body].join('\n'));
  return import(pathToFileURL(file).href);
}

async function checkPackedCode(directory) {
  const code = await loadPackedCode(directory);
  let checks = 0;
  const same = (actual, expected, label) => {
    assert.deepEqual(actual, expected, label);
    checks += 1;
  };

  const body = Buffer.from('{"id": "evt_1"}');
  const sign = (key) => createHmac('sha256', key).update(body).digest('hex');
  const verify = code.verifyHmacSha256Hex;
  same(verify(body, sign('new'), ['new', 'old']), true, 'current secret');
  same(verify(body, sign('old'), ['new', 'old']), true, 'previous secret');
  same(verify(body, sign('other'), ['new', 'old']), false, 'wrong secret');
  same(
    verify(Buffer.from('{"id":"evt_1"}'), sign('new'), ['new']),
    false,
    'body'
  );
  for (const bad of [
    undefined,
    '',
    'zz',
    sign('new').slice(2),
    `${sign('new')}00`,
  ]) {
    same(verify(body, bad, ['new']), false, `signature ${bad}`);
  }
  assert.throws(() => verify(body, sign(''), ['']), /empty/);

  const inWindow = (age) =>
    code.isWithinReplayWindow(1_000_000 - age, 1_000_000);
  same(
    [300, 301, -60, -61, NaN].map(inWindow),
    [true, false, true, false, false],
    'window'
  );
  same(
    code.retryDelayMs(3, 1000, 60_000, () => 0.5),
    4000,
    'backoff'
  );
  same(
    code.retryDelayMs(5000, 1000, 60_000, () => 0.5),
    30_000,
    'backoff cap'
  );

  const internal = [
    '0.0.0.0',
    '10.1.2.3',
    '100.100.100.200',
    '127.0.0.1',
    '168.63.129.16',
    '169.254.169.254',
    '172.31.255.255',
    '192.0.0.8',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::7f00:1',
    '::ffff:127.0.0.1',
    '::ffff:a9fe:a9fe',
    '64:ff9b::a9fe:a9fe',
    '64:ff9b:1::a9fe:a9fe',
    '2001::1',
    '2001:db8::1',
    '2002:7f00:1::',
    'fd00:ec2::254',
    'fe80::1',
    'fe80::1%eth0',
    'fec0::1',
    'ff02::1',
    'localhost',
    '',
  ];
  for (const address of internal) {
    same(code.isPublicAddress(address), false, address);
  }
  const reachable = [
    '1.1.1.1',
    '172.32.0.1',
    '100.128.0.1',
    '2606:4700::1111',
    '2a00:1450::1',
  ];
  for (const address of reachable) {
    same(code.isPublicAddress(address), true, address);
  }

  const refused = [
    'http://example.com/',
    'https://user:pass@example.com/',
    'https://example.com:8443/',
    'https://127.0.0.1/',
    'https://0x7f000001/',
    'https://2130706433/',
    'https://0177.0.0.1/',
    'https://[::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[64:ff9b::a9fe:a9fe]/',
    'https://169.254.169.254/latest/meta-data/',
  ];
  for (const target of refused) {
    assert.throws(
      () => code.openWebhook(target),
      /not (allowed|public)/,
      target
    );
    checks += 1;
  }
  // A name is only known to be internal once the socket looks it up.
  const outcome = await new Promise((resolve) => {
    const request = code.openWebhook('https://localhost/');
    request.on('error', (error) => resolve(error.message));
    request.on('response', () => resolve('connected'));
    request.end();
  });
  same(outcome, 'Webhook host is not public', 'localhost');
  return checks;
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-webhook-pack-verify-'));
try {
  const codeChecks = await checkPackedCode(tmp);

  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
  const mcpConfig = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'webhook-security',
        path: imagePath,
        sha256: byteSha256,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'box:reader',
      },
    ],
  };
  writeFileSync(mcpConfigPath, `${JSON.stringify(mcpConfig, null, 2)}\n`);

  const searchPayload = await queryViaMcp(
    mcpConfigPath,
    'timingSafeEqual rawBody'
  );
  assert.ok(
    (searchPayload.hits || []).length > 0,
    'expected MCP knolo_search hits for "timingSafeEqual rawBody"'
  );
  const receiptId = searchPayload.receipts?.[0]?.receiptId || '';
  assert.match(receiptId, /^qr_/, 'expected qr_ receipt id from MCP search');

  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
      '--redact',
      '--out',
      bundleOut,
    ],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr);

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
  assert.equal(verifyReport.stateRoot, image.stateRoot);

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);

  // Tamper check: mutating a replayed query term must fail verification.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.textQuery.terms = [
    { text: 'nonexistentterm', phrase: false },
  ];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  const tamperedReport = {
    ok: false,
    exitCode: tampered.status,
    error: (tampered.stderr || '').trim(),
  };

  if (writeFixtures) {
    writeFileSync(
      path.join(verifyDir, 'search.receipt.json'),
      readFileSync(bundleOut)
    );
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
      `${JSON.stringify(tamperedReport, null, 2)}\n`
    );
  } else {
    const committedBundle = path.join(verifyDir, 'search.receipt.json');
    const committedVerify = runCli(
      ['receipt', 'verify', committedBundle, '--pack', imagePath],
      repo
    );
    assert.equal(
      committedVerify.status,
      0,
      `committed receipt failed verify: ${committedVerify.stderr}`
    );
    const committedCite = runCli(
      ['receipt', 'cite', committedBundle, '--pack', imagePath],
      repo
    );
    assert.equal(
      committedCite.status,
      0,
      `committed receipt failed cite: ${committedCite.stderr}`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        byteSha256,
        stateRoot: image.stateRoot,
        mcpReceiptId: receiptId,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
        skillsVerified: requiredQueries.length,
        codeChecks,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
