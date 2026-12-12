// End-to-end offline verification for the Kubernetes Production Incident Runbook Pack:
// 1. Rebuilds the V5 pack twice from skills/ into isolated temp directories and checks
//    byte-for-byte reproducibility against verification/skills.v5 and pins.json.
// 2. Verifies the committed redacted receipts and verified-answer citation via @knolo/cli,
//    @knolo/core (verifyKnoloReceiptBundleV1), and @knolo/tools (citeReceiptBundle).
// 3. Mounts verification/skills.v5 over stdio @knolo/mcp, executes grounded SRE queries
//    across all 6 runbooks plus an ungrounded fail-closed query, exports redacted bundles,
//    and verifies/cites them offline.
// 4. Asserts fail-closed rejection on pack byte tamper, receipt plan tamper, and
//    raw-bundle byte binding mismatch.
//
// Usage: node examples/kubernetes-incident-runbook-pack/smoke.mjs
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

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const skillsDir = path.join(here, 'skills');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const exportReportPath = path.join(verifyDir, 'export-report.json');
const recordMode = process.argv.includes('--record');

for (const required of [
  'packages/core/dist/index.js',
  'packages/knolo-tools/dist/index.js',
  'packages/box/dist/cli.js',
  'packages/mcp/dist/cli.js',
]) {
  assert.equal(
    existsSync(path.join(repo, required)),
    true,
    `Missing built artifact ${required}. Run workspace builds first.`
  );
}

const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);
const tools = await import(
  pathToFileURL(path.join(repo, 'packages/knolo-tools/dist/index.js')).href
);

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function runNode(bin, args, env = {}) {
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

function buildIsolatedPack(baseDir) {
  const publisher = path.join(baseDir, 'publisher');
  const managed = path.join(publisher, 'managed-skills');
  const exportOut = path.join(baseDir, 'export');
  const configPath = path.join(publisher, 'box.config.json');
  mkdirSync(managed, { recursive: true });
  mkdirSync(exportOut, { recursive: true });
  const env = { HOME: publisher, USERPROFILE: publisher };

  for (const args of [
    [
      'init',
      '--config',
      configPath,
      '--skills',
      skillsDir,
      '--managed-skills',
      managed,
      '--agent',
      'publisher',
      '--force',
    ],
    ['build', '--config', configPath],
    [
      'export',
      '--config',
      configPath,
      '--out',
      exportOut,
      '--license',
      'Apache-2.0',
    ],
  ]) {
    const res = runNode(boxBin, args, env);
    assert.equal(
      res.status,
      0,
      `knolo-box ${args[0]} failed: ${res.stderr || res.stdout}`
    );
  }

  const bytes = readFileSync(path.join(exportOut, 'skills.v5'));
  const report = JSON.parse(
    readFileSync(path.join(exportOut, 'export-report.json'), 'utf8')
  );
  const pins = JSON.parse(
    readFileSync(path.join(publisher, '.knolo/box/pins.json'), 'utf8')
  );
  return { bytes, report, pins };
}

async function runMcpSession(configPath, callback) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repo,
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
        reject(new Error(`Timed out waiting for ${method}\n${stderr}`));
      }, 20000);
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

  function notify(method, params = {}) {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
    );
  }

  try {
    const initialized = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: {
        name: 'kubernetes-incident-runbook-smoke',
        version: '1.0.0',
      },
    });
    assert.equal(initialized.serverInfo.name, 'knolo');
    notify('notifications/initialized');
    return await callback({ request });
  } catch (error) {
    if (stderr.trim()) {
      process.stderr.write(`MCP stderr:\n${stderr}\n`);
    }
    throw error;
  } finally {
    rl.close();
    child.kill('SIGTERM');
  }
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-k8s-runbook-smoke-'));
try {
  // 1. Deterministic V5 rebuild check across two isolated publisher environments.
  const buildA = buildIsolatedPack(path.join(tmp, 'build-a'));
  const buildB = buildIsolatedPack(path.join(tmp, 'build-b'));

  assert.equal(
    Buffer.compare(buildA.bytes, buildB.bytes),
    0,
    'two isolated builds must be byte-for-byte identical'
  );
  assert.equal(buildA.report.ok, true);
  assert.equal(buildA.report.license, 'Apache-2.0');
  assert.deepEqual(buildA.report.findings, []);
  assert.equal(
    buildA.pins.scopes.skills.sha256,
    buildB.pins.scopes.skills.sha256
  );
  assert.equal(
    buildA.pins.scopes.skills.stateRoot,
    buildB.pins.scopes.skills.stateRoot
  );

  // Check committed image, pins, and export report match the deterministic build.
  const committedBytes = readFileSync(imagePath);
  const byteSha256 = sha256Hex(committedBytes);
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const exportReport = JSON.parse(readFileSync(exportReportPath, 'utf8'));

  assert.equal(
    Buffer.compare(committedBytes, buildA.bytes),
    0,
    'committed verification/skills.v5 must match fresh rebuild bytes'
  );
  assert.equal(byteSha256, pins.scopes.skills.sha256, 'sha256 pin mismatch');
  core.verifyKnowledgeImageV5(committedBytes);
  const mounted = core.mountKnowledgeImageV5(committedBytes);
  assert.equal(
    mounted.stateRoot,
    pins.scopes.skills.stateRoot,
    'stateRoot pin mismatch'
  );
  assert.equal(exportReport.ok, true);
  assert.equal(exportReport.license, 'Apache-2.0');
  assert.deepEqual(exportReport.findings, []);
  assert.equal(exportReport.images[0].path, 'verification/skills.v5');
  assert.equal(exportReport.images[0].sha256, byteSha256);
  assert.equal(exportReport.images[0].stateRoot, mounted.stateRoot);

  const cliVerifyImage = runNode(cliBin, ['verify', imagePath]);
  assert.equal(cliVerifyImage.status, 0, cliVerifyImage.stderr);

  // 2. Live stdio @knolo/mcp mount, positive grounded queries, and negative fail-closed query.
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    mcpConfigPath,
    `${JSON.stringify(
      {
        agentId: 'sre-oncall-smoke',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: mounted.stateRoot,
            policyPath,
            agents: ['sre-oncall-smoke'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const groundedCases = [
    {
      query: 'working set cgroup terminationMessagePolicy',
      expectedPath: 'skills/01-oomkilled-exit-137/SKILL.md',
    },
    {
      query: 'initContainers CreateContainerConfigError',
      expectedPath: 'skills/02-crashloopbackoff-triage/SKILL.md',
    },
    {
      query: 'PodDisruptionBudget minAvailable drain',
      expectedPath: 'skills/03-probes-and-rollout-deadlocks/SKILL.md',
    },
    {
      query: 'FailedScheduling topologySpreadConstraints',
      expectedPath: 'skills/04-scheduling-and-eviction/SKILL.md',
    },
    {
      query: 'ndots CoreDNS conntrack',
      expectedPath: 'skills/05-dns-and-networkpolicy-triage/SKILL.md',
    },
    {
      query: 'ReadWriteOnce Multi-Attach Recreate',
      expectedPath: 'skills/06-storage-and-statefulset-triage/SKILL.md',
    },
  ];
  const ungroundedQuery = 'GraphQL Apollo federation subgraph';

  const mcpResults = await runMcpSession(mcpConfigPath, async ({ request }) => {
    const listed = await request('tools/list');
    const toolNames = listed.tools.map((tool) => tool.name);
    for (const expectedTool of [
      'knolo_search',
      'knolo_get',
      'knolo_verify',
      'knolo_status',
    ]) {
      assert.equal(
        toolNames.includes(expectedTool),
        true,
        `missing MCP tool ${expectedTool}`
      );
    }

    const status = await request('tools/call', {
      name: 'knolo_status',
      arguments: {},
    });
    assert.notEqual(status.isError, true);
    assert.equal(
      status.structuredContent.mounts[0].stateRoot,
      mounted.stateRoot
    );

    const verified = await request('tools/call', {
      name: 'knolo_verify',
      arguments: { imageId: 'skills' },
    });
    assert.notEqual(verified.isError, true);
    assert.equal(verified.structuredContent.results[0].valid, true);
    assert.equal(
      verified.structuredContent.results[0].stateRoot,
      mounted.stateRoot
    );

    const positiveHits = [];
    let primaryReceiptId = '';
    let primaryHit = null;

    for (const testCase of groundedCases) {
      const search = await request('tools/call', {
        name: 'knolo_search',
        arguments: { query: testCase.query, imageIds: ['skills'], limit: 5 },
      });
      assert.notEqual(search.isError, true, JSON.stringify(search));
      const payload = search.structuredContent;
      assert.ok(
        Array.isArray(payload.hits) && payload.hits.length > 0,
        `expected grounded hits for "${testCase.query}"`
      );
      const matched = payload.hits.some(
        (hit) =>
          typeof hit.excerpt === 'string' &&
          hit.excerpt.includes(`source: ${testCase.expectedPath}`)
      );
      assert.equal(
        matched,
        true,
        `expected source ${testCase.expectedPath} in hits for "${testCase.query}", got ${JSON.stringify(payload.hits.map((h) => h.excerpt.split('\n')[0]))}`
      );
      const receiptId = payload.receipts?.[0]?.receiptId || '';
      assert.match(receiptId, /^qr_[a-f0-9]{24}$/);
      if (!primaryReceiptId) {
        primaryReceiptId = receiptId;
        primaryHit = payload.hits[0];
      }
      positiveHits.push({
        query: testCase.query,
        hitCount: payload.hits.length,
        receiptId,
      });
    }

    const loaded = await request('tools/call', {
      name: 'knolo_get',
      arguments: {
        imageId: 'skills',
        objectId: primaryHit.objectId,
        stateRoot: primaryHit.stateRoot,
      },
    });
    assert.notEqual(loaded.isError, true);
    assert.match(loaded.structuredContent.content, /memory\.max/);
    assert.match(loaded.structuredContent.content, /terminationMessagePolicy/);

    // Negative / ungrounded query must fail closed with zero hits and a verifiable receipt.
    const ungrounded = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: ungroundedQuery, imageIds: ['skills'], limit: 5 },
    });
    assert.notEqual(ungrounded.isError, true);
    assert.equal(ungrounded.structuredContent.hits.length, 0);
    assert.equal(ungrounded.structuredContent.receipts?.[0]?.match, 'none');
    const ungroundedReceiptId =
      ungrounded.structuredContent.receipts?.[0]?.receiptId || '';
    assert.match(ungroundedReceiptId, /^qr_[a-f0-9]{24}$/);

    return { positiveHits, primaryReceiptId, ungroundedReceiptId };
  });

  // 3. Export, verify, and cite live positive and negative receipts into temp files.
  const livePositiveBundlePath = path.join(tmp, 'live-search.receipt.json');
  const exportPos = runNode(cliBin, [
    'receipt',
    'export',
    mcpResults.primaryReceiptId,
    '--config',
    mcpConfigPath,
    '--redact',
    '--out',
    livePositiveBundlePath,
  ]);
  assert.equal(exportPos.status, 0, exportPos.stderr);

  const verifyPos = runNode(cliBin, [
    'receipt',
    'verify',
    livePositiveBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verifyPos.status, 0, verifyPos.stderr);
  const livePosVerifyReport = JSON.parse(verifyPos.stdout);
  assert.equal(livePosVerifyReport.ok, true);
  assert.equal(livePosVerifyReport.integrity, 'record-and-replay');
  assert.equal(livePosVerifyReport.redactedCaller, true);
  assert.equal(livePosVerifyReport.decision, 'allow');

  const citePos = runNode(cliBin, [
    'receipt',
    'cite',
    livePositiveBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(citePos.status, 0, citePos.stderr);
  const livePosCiteReport = JSON.parse(citePos.stdout);
  assert.equal(livePosCiteReport.version, 'knolo-verified-answer-v1');
  assert.equal(livePosCiteReport.pack.byteSha256, byteSha256);
  assert.equal(livePosCiteReport.pack.stateRoot, mounted.stateRoot);

  // Programmatic verification via @knolo/core and @knolo/tools (PR #539 raw-bundle binding).
  const livePosRawBytes = readFileSync(livePositiveBundlePath);
  const livePosBundle = JSON.parse(livePosRawBytes.toString('utf8'));
  const liveCoreReport = core.verifyKnoloReceiptBundleV1(
    livePosBundle,
    committedBytes
  );
  assert.deepEqual(liveCoreReport, livePosVerifyReport);
  const liveToolsCitation = tools.citeReceiptBundle(
    livePosBundle,
    committedBytes,
    livePosRawBytes
  );
  assert.deepEqual(liveToolsCitation.report, livePosVerifyReport);
  assert.deepEqual(liveToolsCitation.answer, livePosCiteReport);

  // Export and verify live zero-hit ungrounded receipt.
  const liveUngroundedBundlePath = path.join(
    tmp,
    'live-ungrounded.receipt.json'
  );
  const exportNeg = runNode(cliBin, [
    'receipt',
    'export',
    mcpResults.ungroundedReceiptId,
    '--config',
    mcpConfigPath,
    '--redact',
    '--out',
    liveUngroundedBundlePath,
  ]);
  assert.equal(exportNeg.status, 0, exportNeg.stderr);

  const verifyNeg = runNode(cliBin, [
    'receipt',
    'verify',
    liveUngroundedBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verifyNeg.status, 0, verifyNeg.stderr);
  const liveNegVerifyReport = JSON.parse(verifyNeg.stdout);
  assert.equal(liveNegVerifyReport.ok, true);
  assert.equal(liveNegVerifyReport.integrity, 'record-and-replay');
  assert.equal(liveNegVerifyReport.redactedCaller, true);
  const liveNegRawBytes = readFileSync(liveUngroundedBundlePath);
  const liveNegBundle = JSON.parse(liveNegRawBytes.toString('utf8'));
  assert.equal(liveNegBundle.receipt.hitCount, 0);
  assert.equal(liveNegBundle.receipt.match, 'none');
  const liveNegCitation = tools.citeReceiptBundle(
    liveNegBundle,
    committedBytes,
    liveNegRawBytes
  );
  assert.equal(liveNegCitation.report.ok, true);

  // 4. Fail-closed tamper verification across 3 independent vectors.
  // Vector A: flip 1 byte of the V5 pack copy.
  const tamperedPackPath = path.join(tmp, 'tampered-skills.v5');
  const tamperedPackBytes = Buffer.from(committedBytes);
  tamperedPackBytes[tamperedPackBytes.length - 1] ^= 0x01;
  writeFileSync(tamperedPackPath, tamperedPackBytes);
  const tamperPackCli = runNode(cliBin, [
    'receipt',
    'verify',
    livePositiveBundlePath,
    '--pack',
    tamperedPackPath,
  ]);
  assert.notEqual(
    tamperPackCli.status,
    0,
    'tampered pack image must fail CLI verify'
  );
  assert.match(tamperPackCli.stderr, /pack byte digest mismatch/i);
  assert.throws(
    () => core.verifyKnoloReceiptBundleV1(livePosBundle, tamperedPackBytes),
    /pack byte digest mismatch/i
  );

  // Vector B: tamper with the replayed query search term inside the receipt bundle.
  const tamperedBundlePath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = structuredClone(livePosBundle);
  tamperedBundle.receipt.queryResult.plan.search = 'tamperedqueryterm';
  writeFileSync(
    tamperedBundlePath,
    `${JSON.stringify(tamperedBundle, null, 2)}\n`
  );
  const tamperBundleCli = runNode(cliBin, [
    'receipt',
    'verify',
    tamperedBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.notEqual(
    tamperBundleCli.status,
    0,
    'tampered receipt query plan must fail CLI verify'
  );
  assert.throws(() =>
    core.verifyKnoloReceiptBundleV1(tamperedBundle, committedBytes)
  );

  // Vector C: tamper rawBundle bytes passed to @knolo/tools citeReceiptBundle.
  const mismatchedRaw = structuredClone(livePosBundle);
  mismatchedRaw.receipt.durationMs =
    (mismatchedRaw.receipt.durationMs ?? 0) + 1;
  assert.throws(
    () =>
      tools.citeReceiptBundle(
        livePosBundle,
        committedBytes,
        Buffer.from(`${JSON.stringify(mismatchedRaw, null, 2)}\n`, 'utf8')
      ),
    /Raw receipt bundle bytes do not match the parsed bundle/i
  );

  if (recordMode) {
    copyFileSync(
      livePositiveBundlePath,
      path.join(verifyDir, 'search.receipt.json')
    );
    writeFileSync(
      path.join(verifyDir, 'search.verify.json'),
      `${JSON.stringify(livePosVerifyReport, null, 2)}\n`
    );
    writeFileSync(
      path.join(verifyDir, 'search.cite.json'),
      `${JSON.stringify(livePosCiteReport, null, 2)}\n`
    );
    writeFileSync(
      path.join(verifyDir, 'search.verify-tampered.json'),
      `${JSON.stringify(
        {
          ok: false,
          exitCode: tamperPackCli.status,
          error: (tamperPackCli.stderr || '').trim(),
        },
        null,
        2
      )}\n`
    );
    copyFileSync(
      liveUngroundedBundlePath,
      path.join(verifyDir, 'ungrounded.receipt.json')
    );
    writeFileSync(
      path.join(verifyDir, 'ungrounded.verify.json'),
      `${JSON.stringify(liveNegVerifyReport, null, 2)}\n`
    );
  } else {
    // 5. Verify the committed verification/ receipt artifacts match and replay cleanly.
    const committedSearchPath = path.join(verifyDir, 'search.receipt.json');
    const committedSearchRaw = readFileSync(committedSearchPath);
    const committedSearchBundle = JSON.parse(
      committedSearchRaw.toString('utf8')
    );
    const expectedVerify = JSON.parse(
      readFileSync(path.join(verifyDir, 'search.verify.json'), 'utf8')
    );
    const expectedCite = JSON.parse(
      readFileSync(path.join(verifyDir, 'search.cite.json'), 'utf8')
    );

    const committedCliVerify = runNode(cliBin, [
      'receipt',
      'verify',
      committedSearchPath,
      '--pack',
      imagePath,
    ]);
    assert.equal(committedCliVerify.status, 0, committedCliVerify.stderr);
    assert.deepEqual(JSON.parse(committedCliVerify.stdout), expectedVerify);

    const committedCliCite = runNode(cliBin, [
      'receipt',
      'cite',
      committedSearchPath,
      '--pack',
      imagePath,
    ]);
    assert.equal(committedCliCite.status, 0, committedCliCite.stderr);
    assert.deepEqual(JSON.parse(committedCliCite.stdout), expectedCite);

    const committedToolsCite = tools.citeReceiptBundle(
      committedSearchBundle,
      committedBytes,
      committedSearchRaw
    );
    assert.deepEqual(committedToolsCite.report, expectedVerify);
    assert.deepEqual(committedToolsCite.answer, expectedCite);

    const committedUngroundedPath = path.join(
      verifyDir,
      'ungrounded.receipt.json'
    );
    const committedUngroundedRaw = readFileSync(committedUngroundedPath);
    const committedUngroundedBundle = JSON.parse(
      committedUngroundedRaw.toString('utf8')
    );
    const expectedUngroundedVerify = JSON.parse(
      readFileSync(path.join(verifyDir, 'ungrounded.verify.json'), 'utf8')
    );
    const committedUngroundedCli = runNode(cliBin, [
      'receipt',
      'verify',
      committedUngroundedPath,
      '--pack',
      imagePath,
    ]);
    assert.equal(
      committedUngroundedCli.status,
      0,
      committedUngroundedCli.stderr
    );
    assert.deepEqual(
      JSON.parse(committedUngroundedCli.stdout),
      expectedUngroundedVerify
    );
    assert.equal(committedUngroundedBundle.receipt.hitCount, 0);
    assert.equal(committedUngroundedBundle.receipt.match, 'none');
    assert.deepEqual(
      tools.citeReceiptBundle(
        committedUngroundedBundle,
        committedBytes,
        committedUngroundedRaw
      ).report,
      expectedUngroundedVerify
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        deterministicRebuildMatches: true,
        byteSha256,
        stateRoot: mounted.stateRoot,
        chunks: exportReport.images[0].chunks,
        groundedQueriesVerified: mcpResults.positiveHits.length,
        ungroundedZeroHitVerified: true,
        liveBundleSha256: livePosCiteReport.bundleSha256,
        tamperVectorsRejected: [
          'pack-byte-flip',
          'receipt-plan-tamper',
          'raw-bundle-mismatch',
        ],
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
