// Read-only end-to-end verification suite for the SLSA v1.0 Provenance & SBOM Verification Pack.
// Never modifies committed repository files; all scratch data stays in an exclusive temp directory.
// Runs both directly (`node examples/slsa-sbom-provenance-pack/verify.mjs`)
// and under Node's test runner (`node --test examples/slsa-sbom-provenance-pack/verify.mjs`).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';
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
const committedReceiptPath = path.join(verifyDir, 'search.receipt.json');
const committedVerifyPath = path.join(verifyDir, 'search.verify.json');
const committedCitePath = path.join(verifyDir, 'search.cite.json');
const committedTamperedPath = path.join(
  verifyDir,
  'search.verify-tampered.json'
);

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

const SKILL_PROBES = [
  {
    skill: 'slsa-v1-provenance-verification',
    query: 'buildDefinition externalParameters builder',
    expectedTerms: ['https://slsa.dev/provenance/v1', 'builder.id'],
  },
  {
    skill: 'artifact-digest-binding',
    query: 'TOCTOU manifest digest index',
    expectedTerms: ['TOCTOU', 'application/vnd.oci.image.index.v1+json'],
  },
  {
    skill: 'sbom-drift-and-completeness',
    query: 'CycloneDX PURL vendored lockfile',
    expectedTerms: ['CycloneDX', 'CreationInfo.specVersion', 'go.sum', 'PURL'],
  },
  {
    skill: 'hermetic-build-isolation',
    query: 'SOURCE_DATE_EPOCH hermetic ephemeral trimpath',
    expectedTerms: [
      'SLSA v1.0 Build L3',
      'runDetails.builder.id',
      'SOURCE_DATE_EPOCH',
      'ephemeral',
    ],
  },
  {
    skill: 'ci-gate-fail-closed-policy',
    query: 'fail-closed revoked provenance offline',
    expectedTerms: [
      'default: deny',
      'trusted_root.json',
      'Verification Policy',
      'AUDIT_UNAVAILABLE',
    ],
  },
];

function isolatedEnv(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const key of Object.keys(env)) {
    if (key.startsWith('KNOLO_') || key === 'GROK_HOME') delete env[key];
  }
  return env;
}

function runCli(args, env) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env,
  });
}

function assertCliSuccess(result, label) {
  assert.equal(
    result.error,
    undefined,
    `${label}: process spawn must not error (${result.error})`
  );
  assert.equal(
    result.signal,
    null,
    `${label}: process must not terminate via signal (${result.signal})`
  );
  assert.equal(
    result.status,
    0,
    `${label}: expected exit status 0, got ${result.status}\n${result.stderr || result.stdout}`
  );
}

function assertTamperRejected(result, expectedPattern, label) {
  assert.equal(
    result.error,
    undefined,
    `${label}: process spawn must not error (${result.error})`
  );
  assert.equal(
    result.signal,
    null,
    `${label}: process must not terminate via signal (${result.signal})`
  );
  assert.equal(
    result.status,
    1,
    `${label}: must fail closed with exit status 1 (got ${result.status})`
  );
  const output = (result.stderr || result.stdout || '').trim();
  assert.match(
    output,
    expectedPattern,
    `${label}: expected error matching ${expectedPattern}, got: ${output}`
  );
  return output;
}

async function withMcpSession(mcpConfigPath, env, fn) {
  const child = spawn(process.execPath, [mcpBin, '--config', mcpConfigPath], {
    cwd: repo,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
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

  const request = (method, params = {}) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}\n${stderr}`));
      }, 30_000);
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
  };

  const callTool = async (name, args) => {
    const response = await request('tools/call', { name, arguments: args });
    if (response.isError) {
      throw new Error(`${name} returned error: ${JSON.stringify(response)}`);
    }
    const textPart = (response.content ?? []).find(
      (part) => part.type === 'text'
    );
    return (
      response.structuredContent ?? (textPart ? JSON.parse(textPart.text) : {})
    );
  };

  try {
    const init = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'slsa-sbom-pack-verifier', version: '1.0.0' },
    });
    assert.ok(init?.serverInfo?.name, 'MCP initialize must return serverInfo');
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    const listed = await request('tools/list');
    const toolNames = (listed.tools ?? []).map((t) => t.name);
    for (const required of [
      'knolo_search',
      'knolo_get',
      'knolo_verify',
      'knolo_status',
    ]) {
      assert.ok(
        toolNames.includes(required),
        `MCP server missing tool ${required}`
      );
    }
    return await fn({ callTool });
  } finally {
    rl.close();
    child.stdin.end();
    await new Promise((resolve) => {
      const killTimer = setTimeout(() => {
        child.kill();
        resolve();
      }, 3000);
      child.once('close', () => {
        clearTimeout(killTimer);
        resolve();
      });
    });
  }
}

function verifyImagePinsAndPrivacy() {
  const bytes = readFileSync(imagePath);
  const byteSha256 = createHash('sha256').update(bytes).digest('hex');
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const exportReport = JSON.parse(readFileSync(exportReportPath, 'utf8'));

  assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
  assert.equal(
    byteSha256,
    exportReport.images[0].sha256,
    'export-report sha256'
  );
  assert.equal(exportReport.ok, true, 'export-report ok');
  assert.equal(exportReport.license, 'Apache-2.0', 'export-report license');
  assert.deepEqual(exportReport.overrides, [], 'zero export overrides');
  assert.deepEqual(exportReport.findings, [], 'zero export findings');

  core.verifyKnowledgeImageV5(bytes);
  const image = core.mountKnowledgeImageV5(bytes);
  assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');
  assert.equal(
    image.stateRoot,
    exportReport.images[0].stateRoot,
    'export-report stateRoot'
  );

  // Confirm zero private scopes, secrets, emails, or home paths inside the image.
  const publishCheck = core.checkKnowledgePublishV5(bytes, {
    license: 'Apache-2.0',
  });
  assert.equal(publishCheck.ok, true, 'publish safety check must pass');
  assert.deepEqual(publishCheck.scopes, ['skills'], 'only public skills scope');
  assert.deepEqual(publishCheck.findings, [], 'zero publish safety findings');
  assert.deepEqual(publishCheck.overrides, [], 'zero publish overrides');

  return {
    byteSha256,
    stateRoot: image.stateRoot,
    bytes: bytes.byteLength,
    chunks: publishCheck.chunks,
  };
}

function verifyCommittedReceiptArtifacts(pinInfo) {
  const tmpEnv = isolatedEnv(os.tmpdir());
  const verifyRun = runCli(
    ['receipt', 'verify', committedReceiptPath, '--pack', imagePath],
    tmpEnv
  );
  assertCliSuccess(verifyRun, 'committed receipt verify');
  const liveVerify = JSON.parse(verifyRun.stdout);
  const committedVerify = JSON.parse(readFileSync(committedVerifyPath, 'utf8'));
  assert.deepEqual(
    liveVerify,
    committedVerify,
    'committed search.verify.json must match live knolo receipt verify'
  );
  assert.equal(liveVerify.ok, true);
  assert.equal(liveVerify.byteSha256, pinInfo.byteSha256);
  assert.equal(liveVerify.stateRoot, pinInfo.stateRoot);
  assert.equal(liveVerify.integrity, 'record-and-replay');
  assert.equal(liveVerify.redactedCaller, true);
  assert.equal(liveVerify.decision, 'allow');

  const citeRun = runCli(
    ['receipt', 'cite', committedReceiptPath, '--pack', imagePath],
    tmpEnv
  );
  assertCliSuccess(citeRun, 'committed receipt cite');
  const liveCite = JSON.parse(citeRun.stdout);
  const committedCite = JSON.parse(readFileSync(committedCitePath, 'utf8'));
  assert.deepEqual(
    liveCite,
    committedCite,
    'committed search.cite.json must match live knolo receipt cite'
  );
  assert.equal(liveCite.version, 'knolo-verified-answer-v1');
  assert.equal(liveCite.pack.byteSha256, pinInfo.byteSha256);
  assert.equal(liveCite.pack.stateRoot, pinInfo.stateRoot);

  const committedTampered = JSON.parse(
    readFileSync(committedTamperedPath, 'utf8')
  );
  assert.equal(committedTampered.ok, false);
  assert.equal(committedTampered.exitCode, 1);
  assert.match(
    String(committedTampered.error || ''),
    /Receipt bundle query result mismatch: V5 query result root mismatch\./,
    'committed tamper evidence must record expected mismatch reason'
  );

  return {
    committedReceiptId: liveVerify.receiptId,
    committedBundleSha256: liveCite.bundleSha256,
  };
}

async function verifyLiveMcpAndReceipts(pinInfo) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-slsa-pack-verify-'));
  try {
    const env = isolatedEnv(tmp);
    const auditDir = path.join(tmp, 'audit');
    const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
    mkdirSync(auditDir, { recursive: true });

    const mountRun = runCli(
      [
        'mount',
        'add',
        `sha256:${pinInfo.byteSha256}`,
        '--path',
        imagePath,
        '--policy',
        policyPath,
        '--config',
        mcpConfigPath,
        '--id',
        'skills',
        '--agent',
        'verifier',
        '--audit-dir',
        auditDir,
      ],
      env
    );
    assertCliSuccess(mountRun, 'knolo mount add');

    const matchedSkills = [];
    let liveReceiptId = '';

    await withMcpSession(mcpConfigPath, env, async ({ callTool }) => {
      const status = await callTool('knolo_status', {});
      assert.equal(
        status.mounts?.[0]?.stateRoot,
        pinInfo.stateRoot,
        'MCP status stateRoot must match pin'
      );

      const verified = await callTool('knolo_verify', {});
      assert.equal(
        verified.results?.[0]?.valid ?? verified.valid,
        true,
        'MCP knolo_verify must be valid'
      );

      for (const probe of SKILL_PROBES) {
        const search = await callTool('knolo_search', {
          query: probe.query,
          limit: 5,
        });
        const hits = search.hits ?? [];
        assert.ok(
          hits.length > 0,
          `expected MCP search hits for skill ${probe.skill}`
        );

        const skillHits = hits.filter((hit) => {
          const location = String(
            hit.source ?? hit.path ?? hit.excerpt ?? hit.text ?? ''
          );
          return location.includes(probe.skill);
        });
        assert.ok(
          skillHits.length > 0,
          `expected hit from ${probe.skill} for query "${probe.query}", got ${JSON.stringify(hits.map((h) => h.source ?? h.path ?? h.objectId))}`
        );

        if (!liveReceiptId) {
          liveReceiptId =
            search.receipts?.[0]?.receiptId ?? hits[0]?.receiptId ?? '';
        }

        // Read back full matched chunks via paginated knolo_get calls and verify key terms.
        let combinedText = '';
        for (const hit of skillHits) {
          let cursor = 0;
          for (let page = 0; page < 16; page++) {
            let read;
            try {
              read = await callTool('knolo_get', {
                imageId: hit.imageId ?? 'skills',
                objectId: hit.objectId,
                stateRoot: hit.stateRoot ?? pinInfo.stateRoot,
                start: cursor,
              });
            } catch (error) {
              if (
                page > 0 &&
                String(error).includes('Evidence byte range must not be empty')
              ) {
                break;
              }
              throw error;
            }
            const chunkText = read.content ?? read.text ?? '';
            if (!chunkText) break;
            combinedText += chunkText;
            if (typeof read.end !== 'number' || read.end <= cursor) break;
            if (read.end - cursor < 1596) break;
            cursor = read.end;
          }
          combinedText += '\n';
        }
        for (const term of probe.expectedTerms) {
          assert.ok(
            combinedText.includes(term),
            `skill ${probe.skill} missing expected technical term "${term}"`
          );
        }
        matchedSkills.push(probe.skill);
      }
    });

    assert.equal(matchedSkills.length, 5, 'all 5 skills must be verified');
    assert.match(
      liveReceiptId,
      /^qr_[a-f0-9]{24}$/,
      'expected live qr_ receiptId from MCP search'
    );

    const liveBundlePath = path.join(tmp, 'live.receipt.json');
    const exported = runCli(
      [
        'receipt',
        'export',
        liveReceiptId,
        '--config',
        mcpConfigPath,
        '--redact',
        '--out',
        liveBundlePath,
      ],
      env
    );
    assertCliSuccess(exported, 'live receipt export');

    const verifiedLive = runCli(
      ['receipt', 'verify', liveBundlePath, '--pack', imagePath],
      env
    );
    assertCliSuccess(verifiedLive, 'live receipt verify');
    const liveVerifyReport = JSON.parse(verifiedLive.stdout);
    assert.equal(liveVerifyReport.ok, true);
    assert.equal(liveVerifyReport.integrity, 'record-and-replay');
    assert.equal(liveVerifyReport.redactedCaller, true);
    assert.equal(liveVerifyReport.decision, 'allow');

    const citedLive = runCli(
      ['receipt', 'cite', liveBundlePath, '--pack', imagePath],
      env
    );
    assertCliSuccess(citedLive, 'live receipt cite');
    const liveCiteReport = JSON.parse(citedLive.stdout);
    assert.equal(liveCiteReport.version, 'knolo-verified-answer-v1');
    assert.equal(liveCiteReport.pack.byteSha256, pinInfo.byteSha256);
    assert.equal(liveCiteReport.pack.stateRoot, pinInfo.stateRoot);

    // Fail-closed test 1: tampered query plan term in receipt bundle.
    const tamperedBundlePath = path.join(tmp, 'tampered.receipt.json');
    const tamperedBundle = JSON.parse(readFileSync(liveBundlePath, 'utf8'));
    if (
      tamperedBundle.receipt?.queryResult?.plan?.textQuery?.terms?.length > 0
    ) {
      tamperedBundle.receipt.queryResult.plan.textQuery.terms[0].text =
        'tamperedterm';
    } else {
      tamperedBundle.receipt.queryResult.plan.search = 'tamperedterm';
    }
    writeFileSync(
      tamperedBundlePath,
      `${JSON.stringify(tamperedBundle, null, 2)}\n`,
      'utf8'
    );
    const tamperedReceiptRun = runCli(
      ['receipt', 'verify', tamperedBundlePath, '--pack', imagePath],
      env
    );
    const tamperedReceiptError = assertTamperRejected(
      tamperedReceiptRun,
      /Receipt bundle query result mismatch: V5 query result root mismatch\./,
      'tampered receipt query plan'
    );

    // Fail-closed test 2: 1-byte flipped copy of skills.v5.
    const tamperedImagePath = path.join(tmp, 'tampered-skills.v5');
    copyFileSync(imagePath, tamperedImagePath);
    const corrupted = readFileSync(tamperedImagePath);
    corrupted[corrupted.length - 1] ^= 0x01;
    writeFileSync(tamperedImagePath, corrupted);
    const tamperedImageRun = runCli(
      ['receipt', 'verify', liveBundlePath, '--pack', tamperedImagePath],
      env
    );
    const tamperedImageError = assertTamperRejected(
      tamperedImageRun,
      /Receipt bundle pack byte digest mismatch\./,
      '1-byte tampered image copy'
    );

    return {
      skillsVerified: matchedSkills,
      liveReceiptId,
      liveBundleSha256: liveCiteReport.bundleSha256,
      tamperedReceiptRejected: true,
      tamperedReceiptError,
      tamperedImageRejected: true,
      tamperedImageError,
    };
  } finally {
    rmSync(tmp, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
}

if (process.env.NODE_TEST_CONTEXT) {
  let pinInfo;
  test('verifies pinned skills.v5 digest, stateRoot, and zero publish findings', () => {
    pinInfo = verifyImagePinsAndPrivacy();
  });

  test('verifies committed receipt bundle, cite report, and tamper evidence', () => {
    verifyCommittedReceiptArtifacts(pinInfo);
  });

  test('queries all 5 skills via @knolo/mcp stdio, verifies live receipts, and rejects tampering', async () => {
    await verifyLiveMcpAndReceipts(pinInfo);
  });
} else {
  const pinInfo = verifyImagePinsAndPrivacy();
  const committed = verifyCommittedReceiptArtifacts(pinInfo);
  const live = await verifyLiveMcpAndReceipts(pinInfo);
  console.log(
    JSON.stringify(
      {
        ok: true,
        ...pinInfo,
        ...committed,
        ...live,
      },
      null,
      2
    )
  );
}
