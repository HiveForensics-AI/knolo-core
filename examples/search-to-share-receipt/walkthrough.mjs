// Search-to-share receipt walkthrough with --redact (#310).
// Runs a local knolo_search over @knolo/mcp, exports both unredacted and redacted
// portable receipt bundles, verifies that --redact omits caller while retaining
// the query text, and checks fail-closed rejection if someone tries to hide the query.
// Usage: node examples/search-to-share-receipt/walkthrough.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

for (const required of [
  path.join(repoRoot, 'packages/core/dist/index.js'),
  path.join(repoRoot, 'packages/box/dist/cli.js'),
  path.join(repoRoot, 'packages/mcp/dist/cli.js'),
]) {
  assert.ok(
    existsSync(required),
    `Build workspaces first (missing ${path.relative(repoRoot, required)})`
  );
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-search-to-share-'));
const home = path.join(tmp, 'home');
const skillsDir = path.join(tmp, 'skills');
const managedDir = path.join(tmp, 'managed-skills');
const auditDir = path.join(tmp, 'audit');
mkdirSync(path.join(skillsDir, 'refund-policy'), { recursive: true });
mkdirSync(managedDir, { recursive: true });
mkdirSync(auditDir, { recursive: true });
mkdirSync(home, { recursive: true });

writeFileSync(
  path.join(skillsDir, 'refund-policy', 'SKILL.md'),
  [
    '---',
    'name: refund-policy',
    'description: Enterprise refund approval rules and SLA windows.',
    '---',
    '',
    '# Enterprise Refund Policy',
    '',
    'Annual enterprise contracts qualify for a pro-rated refund review within 30 calendar days of renewal.',
    '',
  ].join('\n')
);

function runNode(bin, args) {
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
}

const boxConfig = path.join(tmp, 'box.config.json');
for (const step of [
  [
    'init',
    '--config',
    boxConfig,
    '--skills',
    skillsDir,
    '--managed-skills',
    managedDir,
    '--agent',
    'support-desk',
  ],
  ['build', '--config', boxConfig],
]) {
  const res = runNode(boxBin, step);
  assert.equal(res.status, 0, res.stderr || res.stdout);
}

const imagePath = path.join(home, '.knolo/box/skills.v5');
const policyPath = path.join(home, '.knolo/box/policy.json');
const pins = JSON.parse(
  readFileSync(path.join(home, '.knolo/box/pins.json'), 'utf8')
);
const { sha256: byteSha256, stateRoot } = pins.scopes.skills;

const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
writeFileSync(
  mcpConfigPath,
  `${JSON.stringify(
    {
      agentId: 'support-desk',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: imagePath,
          sha256: byteSha256,
          stateRoot,
          policyPath,
          agents: ['support-desk'],
          principal: 'box:reader',
        },
      ],
    },
    null,
    2
  )}\n`
);

const child = spawn(process.execPath, [mcpBin, '--config', mcpConfigPath], {
  cwd: repoRoot,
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
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const entry = pending.get(msg.id);
  if (!entry) return;
  pending.delete(msg.id);
  clearTimeout(entry.timer);
  if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
  else entry.resolve(msg.result);
});

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for ${method}\n${stderr}`));
    }, 15000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

const query = 'enterprise refund review 30 calendar days';

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'search-to-share-walkthrough', version: '1.0.0' },
  });
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`
  );

  // 1. Run local knolo_search over MCP
  const toolRes = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query, limit: 3 },
  });
  assert.ok(!toolRes.isError, JSON.stringify(toolRes));
  const text =
    toolRes.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = toolRes.structuredContent ?? JSON.parse(text);
  assert.ok(Array.isArray(payload.hits) && payload.hits.length > 0);
  const receiptId =
    payload.receipts?.[0]?.receiptId ?? payload.hits[0]?.receiptId;
  assert.match(receiptId ?? '', /^qr_[a-f0-9]{24}$/);

  const rawAuditRecord = JSON.parse(
    readFileSync(path.join(auditDir, `${receiptId}.json`), 'utf8')
  );
  assert.ok(rawAuditRecord.caller, 'raw audit receipt records caller');
  assert.equal(typeof rawAuditRecord.recordDigest, 'string');

  // 2. Export unredacted vs --redact bundle
  const unredactedPath = path.join(tmp, 'unredacted.receipt.json');
  const redactedPath = path.join(tmp, 'redacted.receipt.json');

  const expFull = runNode(cliBin, [
    'receipt',
    'export',
    receiptId,
    '--config',
    mcpConfigPath,
    '--out',
    unredactedPath,
  ]);
  assert.equal(expFull.status, 0, expFull.stderr);

  const expRedacted = runNode(cliBin, [
    'receipt',
    'export',
    receiptId,
    '--config',
    mcpConfigPath,
    '--redact',
    '--out',
    redactedPath,
  ]);
  assert.equal(expRedacted.status, 0, expRedacted.stderr);

  const unredactedBundle = JSON.parse(readFileSync(unredactedPath, 'utf8'));
  const redactedBundle = JSON.parse(readFileSync(redactedPath, 'utf8'));

  // Caller and recordDigest are omitted in the redacted bundle, while query text stays
  assert.ok(unredactedBundle.receipt.caller !== undefined);
  assert.equal(typeof unredactedBundle.receipt.recordDigest, 'string');
  assert.equal(redactedBundle.receipt.caller, undefined);
  assert.equal(redactedBundle.receipt.recordDigest, undefined);
  assert.deepEqual(redactedBundle.redacted, { caller: true });
  assert.equal(redactedBundle.receipt.query, query);
  const planTerms =
    redactedBundle.receipt.queryResult?.plan?.textQuery?.terms?.map(
      (item) => item.text
    ) ?? [];
  assert.ok(planTerms.includes('enterprise') && planTerms.includes('refund'));

  // 3. Verify and cite the redacted bundle against the pinned image
  const verified = runNode(cliBin, [
    'receipt',
    'verify',
    redactedPath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.redactedCaller, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');

  const cited = runNode(cliBin, [
    'receipt',
    'cite',
    redactedPath,
    '--pack',
    imagePath,
  ]);
  assert.equal(cited.status, 0, cited.stderr);
  const citeObject = JSON.parse(cited.stdout);
  assert.equal(citeObject.version, 'knolo-verified-answer-v1');

  // 4. Fail-closed checks when someone tries to hide the query in a shared bundle
  const hiddenAttempts = [
    {
      label: 'delete-receipt-query',
      mutate(copy) {
        delete copy.receipt.query;
      },
    },
    {
      label: 'mask-receipt-query-text',
      mutate(copy) {
        copy.receipt.query = '[REDACTED]';
      },
    },
    {
      label: 'scrub-query-plan-terms',
      mutate(copy) {
        copy.receipt.query = '';
        copy.receipt.queryResult.plan.textQuery.terms = [];
      },
    },
  ];

  const hiddenFailures = [];
  for (const attempt of hiddenAttempts) {
    const candidatePath = path.join(tmp, `${attempt.label}.receipt.json`);
    const copy = JSON.parse(JSON.stringify(redactedBundle));
    attempt.mutate(copy);
    writeFileSync(candidatePath, `${JSON.stringify(copy, null, 2)}\n`);

    const vRes = runNode(cliBin, [
      'receipt',
      'verify',
      candidatePath,
      '--pack',
      imagePath,
    ]);
    assert.notEqual(
      vRes.status,
      0,
      `${attempt.label} must fail closed on verify`
    );

    const cRes = runNode(cliBin, [
      'receipt',
      'cite',
      candidatePath,
      '--pack',
      imagePath,
    ]);
    assert.notEqual(
      cRes.status,
      0,
      `${attempt.label} must fail closed on cite`
    );
    assert.equal(cRes.stdout.trim(), '');

    hiddenFailures.push({
      attempt: attempt.label,
      verifyExitCode: vRes.status,
      error: vRes.stderr.trim(),
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        receiptId,
        byteSha256,
        stateRoot,
        redaction: {
          unredactedHasCaller: Boolean(unredactedBundle.receipt.caller),
          redactedCallerOmitted: redactedBundle.receipt.caller === undefined,
          redactedDigestOmitted:
            redactedBundle.receipt.recordDigest === undefined,
          retainedQuery: redactedBundle.receipt.query,
          retainedPlanTerms: planTerms,
        },
        verifyReport,
        citeObject,
        hiddenQueryRejected: hiddenFailures,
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
