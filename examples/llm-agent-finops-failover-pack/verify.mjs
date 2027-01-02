// End-to-end offline verification for the LLM Agent FinOps & Failover two-pack
// Knowledge Image:
// 1. Checks committed upstream.v5 and derived.v5 pins against pins.json & README.md
// 2. Composes derived.v5 citing upstream.v5, attests the citation, and proves
//    1-byte member tampering fails closed (COMPOSITION_DIGEST_MISMATCH)
// 3. Launches the real workspace @knolo/mcp stdio server with both mounts, runs
//    knolo_status, knolo_verify, knolo_search, and knolo_get
// 4. Exports a redacted receipt bundle, verifies and cites it with @knolo/cli,
//    proves receipt digest tampering fails closed, and verifies the committed
//    sample receipt bundle without modifying the git checkout.
// Usage: node examples/llm-agent-finops-failover-pack/verify.mjs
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
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');

const upstreamPath = path.join(verifyDir, 'upstream.v5');
const derivedPath = path.join(verifyDir, 'derived.v5');
const upstreamPolicyPath = path.join(verifyDir, 'policy.upstream.json');
const derivedPolicyPath = path.join(verifyDir, 'policy.derived.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const committedReceiptPath = path.join(verifyDir, 'search.receipt.json');

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = result.structuredContent ?? JSON.parse(text);
  assert.equal(typeof payload, 'object');
  return payload;
}

const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');

const upstreamSha = createHash('sha256')
  .update(readFileSync(upstreamPath))
  .digest('hex');
const derivedSha = createHash('sha256')
  .update(readFileSync(derivedPath))
  .digest('hex');
const upstreamRoot = pins.packs.upstream.stateRoot;
const derivedRoot = pins.packs.derived.stateRoot;
const expectedCompositionRoot = pins.composition.compositionRoot;

assert.equal(upstreamSha, pins.packs.upstream.sha256, 'upstream.v5 sha256 pin');
assert.equal(derivedSha, pins.packs.derived.sha256, 'derived.v5 sha256 pin');
assert.match(upstreamRoot, /^sha256-[a-f0-9]{64}$/);
assert.match(derivedRoot, /^sha256-[a-f0-9]{64}$/);
assert.match(expectedCompositionRoot, /^sha256-[a-f0-9]{64}$/);
assert.ok(readme.includes(upstreamSha), 'README documents upstream sha256');
assert.ok(readme.includes(upstreamRoot), 'README documents upstream stateRoot');
assert.ok(readme.includes(derivedSha), 'README documents derived sha256');
assert.ok(readme.includes(derivedRoot), 'README documents derived stateRoot');
assert.ok(
  readme.includes(expectedCompositionRoot),
  'README documents compositionRoot'
);
assert.ok(
  existsSync(mcpBin),
  'build @knolo/mcp before running this verification'
);

// Verify both V5 images directly with CLI.
for (const img of [upstreamPath, derivedPath]) {
  const res = runCli(['verify', img]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
}

// Verify committed sample receipt bundle directly.
const committedVerify = runCli([
  'receipt',
  'verify',
  committedReceiptPath,
  '--pack',
  derivedPath,
]);
assert.equal(committedVerify.status, 0, committedVerify.stderr);
const committedReport = JSON.parse(committedVerify.stdout);
assert.equal(committedReport.ok, true);
assert.equal(committedReport.redactedCaller, true);
assert.equal(committedReport.byteSha256, derivedSha);
assert.equal(committedReport.stateRoot, derivedRoot);

const committedCite = runCli([
  'receipt',
  'cite',
  committedReceiptPath,
  '--pack',
  derivedPath,
]);
assert.equal(committedCite.status, 0, committedCite.stderr);
const committedCiteReport = JSON.parse(committedCite.stdout);
assert.equal(committedCiteReport.version, 'knolo-verified-answer-v1');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-agent-finops-verify-'));
try {
  // 1. Compose & attest in temp dir, verify compositionRoot matches pin.
  const membersPath = path.join(tmp, 'members.json');
  const compositionDir = path.join(tmp, 'composition');
  writeFileSync(
    membersPath,
    `${JSON.stringify(
      {
        format: 'composition-members-1',
        version: 1,
        members: [
          {
            alias: 'upstream-finops-invariants',
            kind: 'v5-image',
            path: upstreamPath,
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const composeCreate = runCli([
    'compose',
    'create',
    '--members',
    membersPath,
    '--host',
    derivedPath,
    '--out',
    compositionDir,
  ]);
  assert.equal(composeCreate.status, 0, composeCreate.stderr);

  const composeVerify = runCli(['compose', 'verify', compositionDir]);
  assert.equal(composeVerify.status, 0, composeVerify.stderr);
  const compJson = JSON.parse(
    readFileSync(path.join(compositionDir, 'composition.json'), 'utf8')
  );
  assert.equal(
    compJson.compositionRoot,
    expectedCompositionRoot,
    'recomputed compositionRoot matches committed pin'
  );

  const attestationPath = path.join(compositionDir, 'attestation.json');
  const attestCreate = runCli([
    'attest',
    'create',
    '--composition',
    compositionDir,
    '--subject',
    'composition',
    '--statement',
    'cited',
    '--out',
    attestationPath,
  ]);
  assert.equal(attestCreate.status, 0, attestCreate.stderr);

  const attestVerify = runCli([
    'attest',
    'verify',
    attestationPath,
    '--composition',
    compositionDir,
  ]);
  assert.equal(attestVerify.status, 0, attestVerify.stderr);

  // 2. Fail-closed composition tamper test: flip 1 bit in copied upstream member.
  const memberCopy = path.join(
    compositionDir,
    'members',
    'upstream-finops-invariants.knolo'
  );
  const memberBytes = readFileSync(memberCopy);
  memberBytes[memberBytes.length - 1] ^= 1;
  writeFileSync(memberCopy, memberBytes);
  const tamperedCompose = runCli(['compose', 'verify', compositionDir]);
  assert.notEqual(
    tamperedCompose.status,
    0,
    'tampered composition member must fail closed'
  );
  assert.match(
    `${tamperedCompose.stdout}\n${tamperedCompose.stderr}`,
    /COMPOSITION_DIGEST_MISMATCH/i
  );

  // 3. Drive real local @knolo/mcp stdio server with both pinned mounts.
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const configPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'finops-auditor',
        auditDir,
        mounts: [
          {
            id: 'upstream',
            path: upstreamPath,
            sha256: upstreamSha,
            stateRoot: upstreamRoot,
            policyPath: upstreamPolicyPath,
            agents: ['finops-auditor'],
            principal: 'box:reader',
          },
          {
            id: 'derived',
            path: derivedPath,
            sha256: derivedSha,
            stateRoot: derivedRoot,
            policyPath: derivedPolicyPath,
            agents: ['finops-auditor'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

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

  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'llm-agent-finops-verify', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`
    );

    const listed = await request('tools/list');
    const toolNames = (listed.tools ?? []).map((tool) => tool.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(name), `MCP server exposes ${name}`);
    }

    const statusRes = await request('tools/call', {
      name: 'knolo_status',
      arguments: {},
    });
    assert.ok(!statusRes.isError, JSON.stringify(statusRes));
    const statusPayload = parseToolResult(statusRes);
    assert.equal(statusPayload.mounts?.length, 2, 'both packs are mounted');

    const verifyMountRes = await request('tools/call', {
      name: 'knolo_verify',
      arguments: { imageId: 'upstream' },
    });
    assert.ok(!verifyMountRes.isError, JSON.stringify(verifyMountRes));

    // Query upstream invariants pack.
    const upSearchRes = await request('tools/call', {
      name: 'knolo_search',
      arguments: {
        imageIds: ['upstream'],
        query: 'prompt cache prefix invalidation',
        limit: 3,
      },
    });
    assert.ok(!upSearchRes.isError, JSON.stringify(upSearchRes));
    const upSearch = parseToolResult(upSearchRes);
    assert.ok(upSearch.hits?.length > 0, 'upstream pack returns hits');

    // Query derived circuit-breaker/failover policy pack.
    const derSearchRes = await request('tools/call', {
      name: 'knolo_search',
      arguments: {
        imageIds: ['derived'],
        query: 'circuit breaker failover Retry-After',
        limit: 5,
      },
    });
    assert.ok(!derSearchRes.isError, JSON.stringify(derSearchRes));
    const derSearch = parseToolResult(derSearchRes);
    assert.ok(derSearch.hits?.length > 0, 'derived pack returns hits');
    const receiptId =
      derSearch.receipts?.[0]?.receiptId ?? derSearch.hits[0]?.receiptId;
    assert.match(receiptId ?? '', /^qr_/);

    // Fetch exact object via knolo_get.
    const firstObjectId = derSearch.hits[0]?.objectId;
    assert.ok(firstObjectId, 'search hit includes objectId');
    const getRes = await request('tools/call', {
      name: 'knolo_get',
      arguments: {
        imageId: 'derived',
        objectId: firstObjectId,
        stateRoot: derivedRoot,
      },
    });
    assert.ok(!getRes.isError, JSON.stringify(getRes));

    // 4. Export redacted receipt bundle, verify, cite, and tamper-check.
    const liveBundlePath = path.join(tmp, 'live.receipt.json');
    const exported = runCli([
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      liveBundlePath,
    ]);
    assert.equal(exported.status, 0, exported.stderr || exported.stdout);

    const liveVerify = runCli([
      'receipt',
      'verify',
      liveBundlePath,
      '--pack',
      derivedPath,
    ]);
    assert.equal(liveVerify.status, 0, liveVerify.stderr);
    const liveVerifyReport = JSON.parse(liveVerify.stdout);
    assert.equal(liveVerifyReport.ok, true);
    assert.equal(liveVerifyReport.integrity, 'record-and-replay');
    assert.equal(liveVerifyReport.redactedCaller, true);
    assert.equal(liveVerifyReport.byteSha256, derivedSha);
    assert.equal(liveVerifyReport.stateRoot, derivedRoot);

    const liveCite = runCli([
      'receipt',
      'cite',
      liveBundlePath,
      '--pack',
      derivedPath,
    ]);
    assert.equal(liveCite.status, 0, liveCite.stderr);
    const liveCiteReport = JSON.parse(liveCite.stdout);
    assert.equal(liveCiteReport.version, 'knolo-verified-answer-v1');
    assert.equal(liveCiteReport.pack.byteSha256, derivedSha);
    assert.equal(liveCiteReport.pack.stateRoot, derivedRoot);

    const tamperedReceiptPath = path.join(tmp, 'tampered.receipt.json');
    const tamperedBundle = JSON.parse(readFileSync(liveBundlePath, 'utf8'));
    tamperedBundle.pack.byteSha256 = '0'.repeat(64);
    writeFileSync(
      tamperedReceiptPath,
      `${JSON.stringify(tamperedBundle, null, 2)}\n`
    );
    const tamperedVerify = runCli([
      'receipt',
      'verify',
      tamperedReceiptPath,
      '--pack',
      derivedPath,
    ]);
    assert.notEqual(
      tamperedVerify.status,
      0,
      'tampered receipt digest must fail closed'
    );
    assert.match(
      tamperedVerify.stderr,
      /receipt bundle pack byte digest mismatch/i
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          upstreamSha,
          upstreamRoot,
          derivedSha,
          derivedRoot,
          compositionRoot: expectedCompositionRoot,
          composeVerified: true,
          attestVerified: true,
          compositionTamperRejected: true,
          liveReceiptVerified: true,
          committedReceiptVerified: true,
          receiptTamperRejected: true,
          redactedCaller: liveVerifyReport.redactedCaller,
        },
        null,
        2
      )
    );
  } finally {
    rl.close();
    child.stdin.end();
    child.kill();
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
