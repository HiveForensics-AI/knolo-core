// Build, check for byte/stateRoot drift, or explicitly refresh the pinned
// SLSA v1.0 Provenance & SBOM Verification Knowledge Pack artifacts.
//
// Usage:
//   node examples/slsa-sbom-provenance-pack/build.mjs           # read-only rebuild + drift check (default)
//   node examples/slsa-sbom-provenance-pack/build.mjs --check   # explicit read-only drift check
//   node examples/slsa-sbom-provenance-pack/build.mjs --refresh # rebuild & refresh verification/ snapshots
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
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const skills = path.join(here, 'skills');
const exportDir = path.join(here, 'verification');

function parseMode(argv) {
  let refresh = false;
  let check = false;
  for (const arg of argv) {
    if (arg === '--refresh') refresh = true;
    else if (arg === '--check') check = true;
    else {
      throw new Error(
        `Unknown argument "${arg}". Usage: node examples/slsa-sbom-provenance-pack/build.mjs [--check | --refresh]`
      );
    }
  }
  if (refresh && check) {
    throw new Error('Cannot combine --check and --refresh.');
  }
  return refresh ? 'refresh' : 'check';
}

function isolatedEnv(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const key of Object.keys(env)) {
    if (key.startsWith('KNOLO_') || key === 'GROK_HOME') delete env[key];
  }
  return env;
}

function run(bin, args, env, allowFailure = false) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env,
  });
  if (!allowFailure) {
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    assert.equal(
      result.error,
      undefined,
      `${path.basename(bin)} ${args[0]} failed to spawn: ${result.error}`
    );
    assert.equal(
      result.signal,
      null,
      `${path.basename(bin)} ${args[0]} killed by signal ${result.signal}`
    );
    if (result.status !== 0) {
      throw new Error(
        `${path.basename(bin)} ${args[0]} exited ${result.status}`
      );
    }
  }
  return result;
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
    `${label}: tampered input must fail closed with exit status 1 (got ${result.status})`
  );
  const output = (result.stderr || result.stdout || '').trim();
  assert.match(
    output,
    expectedPattern,
    `${label}: expected failure reason matching ${expectedPattern}, got: ${output}`
  );
  return output;
}

function writeJson(filePath, data) {
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function sha256Of(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function queryViaMcp(mcpConfigPath, env, query) {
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

  try {
    await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'slsa-sbom-pack-builder', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );

    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 5 },
    });
    if (search.isError) {
      throw new Error(`knolo_search failed: ${JSON.stringify(search)}`);
    }
    const textPart = (search.content ?? []).find(
      (part) => part.type === 'text'
    );
    return (
      search.structuredContent ?? (textPart ? JSON.parse(textPart.text) : {})
    );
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

const mode = parseMode(process.argv.slice(2));
// Always build inside a fresh exclusive temp workspace owned solely by this run.
const workRoot = mkdtempSync(path.join(os.tmpdir(), 'knolo-slsa-build-'));

try {
  const publisher = path.join(workRoot, 'publisher');
  const managed = path.join(publisher, 'managed-skills');
  const configPath = path.join(publisher, 'box.config.json');
  const stagingDir = path.join(workRoot, 'staging');
  mkdirSync(managed, { recursive: true });
  mkdirSync(stagingDir, { recursive: true });

  const publisherEnv = isolatedEnv(publisher);

  // 1. Build and publicly export the skills V5 image into stagingDir
  //    (strictly public scope without private export overrides).
  run(
    boxBin,
    [
      'init',
      '--config',
      configPath,
      '--skills',
      skills,
      '--managed-skills',
      managed,
      '--agent',
      'publisher',
      '--force',
    ],
    publisherEnv
  );
  run(boxBin, ['build', '--config', configPath], publisherEnv);
  run(boxBin, ['status', '--config', configPath], publisherEnv);
  run(
    cliBin,
    ['verify', path.join(publisher, '.knolo/box/skills.v5')],
    publisherEnv
  );
  run(
    boxBin,
    [
      'export',
      '--config',
      configPath,
      '--out',
      stagingDir,
      '--license',
      'Apache-2.0',
    ],
    publisherEnv
  );

  const stagedImagePath = path.join(stagingDir, 'skills.v5');
  const stagedReportPath = path.join(stagingDir, 'export-report.json');
  const stagedPinsPath = path.join(publisher, '.knolo/box/pins.json');
  const stagedPolicyPath = path.join(publisher, '.knolo/box/policy.json');

  const stagedReport = JSON.parse(readFileSync(stagedReportPath, 'utf8'));
  assert.equal(stagedReport.ok, true, 'export report must be ok');
  assert.equal(
    stagedReport.license,
    'Apache-2.0',
    'export license must be Apache-2.0'
  );
  assert.deepEqual(
    stagedReport.overrides,
    [],
    'export overrides must be empty'
  );
  assert.deepEqual(stagedReport.findings, [], 'export findings must be empty');
  for (const img of stagedReport.images ?? []) {
    if (img.path) img.path = `verification/${img.scope}.v5`;
  }

  const stagedPins = JSON.parse(readFileSync(stagedPinsPath, 'utf8'));
  const stagedSkillPin = stagedPins.scopes.skills;
  assert.ok(stagedSkillPin?.sha256, 'missing skills sha256 pin');
  assert.ok(stagedSkillPin?.stateRoot, 'missing skills stateRoot pin');

  const rebuiltBytes = readFileSync(stagedImagePath);
  const rebuiltSha256 = sha256Of(rebuiltBytes);
  assert.equal(
    rebuiltSha256,
    stagedSkillPin.sha256,
    'staged skills.v5 digest must match pins.json'
  );

  // Default read-only mode: compare rebuilt bytes & pins against committed verification/.
  if (mode === 'check') {
    const committedImagePath = path.join(exportDir, 'skills.v5');
    const committedPinsPath = path.join(exportDir, 'pins.json');
    const committedReportPath = path.join(exportDir, 'export-report.json');
    for (const required of [
      committedImagePath,
      committedPinsPath,
      committedReportPath,
    ]) {
      assert.ok(
        existsSync(required),
        `Missing committed artifact ${required}. Run with --refresh to generate verification snapshots.`
      );
    }

    const committedBytes = readFileSync(committedImagePath);
    const committedSha256 = sha256Of(committedBytes);
    const committedPins = JSON.parse(readFileSync(committedPinsPath, 'utf8'));
    const committedReport = JSON.parse(
      readFileSync(committedReportPath, 'utf8')
    );

    assert.equal(
      rebuiltSha256,
      committedSha256,
      `Rebuilt skills.v5 SHA-256 (${rebuiltSha256}) drifted from committed verification/skills.v5 (${committedSha256}). Run with --refresh if skills changed intentionally.`
    );
    assert.ok(
      rebuiltBytes.equals(committedBytes),
      'Rebuilt skills.v5 bytes differ from committed verification/skills.v5.'
    );
    assert.equal(
      stagedSkillPin.stateRoot,
      committedPins.scopes.skills.stateRoot,
      'Rebuilt stateRoot drifted from committed verification/pins.json.'
    );
    assert.equal(
      stagedSkillPin.sourceDigest,
      committedPins.scopes.skills.sourceDigest,
      'Rebuilt sourceDigest drifted from committed verification/pins.json.'
    );
    assert.equal(
      stagedReport.images[0].chunks,
      committedReport.images[0].chunks,
      'Rebuilt chunk count drifted from committed verification/export-report.json.'
    );

    console.log(
      `\nRebuild drift check passed:\n${JSON.stringify(
        {
          ok: true,
          mode: 'check',
          drift: false,
          image: 'verification/skills.v5',
          byteSha256: rebuiltSha256,
          stateRoot: stagedSkillPin.stateRoot,
          sourceDigest: stagedSkillPin.sourceDigest,
          bytes: rebuiltBytes.byteLength,
          chunks: stagedReport.images[0].chunks,
        },
        null,
        2
      )}`
    );
  } else {
    // Explicit --refresh mode: publish verified outputs into verification/.
    mkdirSync(exportDir, { recursive: true });
    const imageDest = path.join(exportDir, 'skills.v5');
    const pinsDest = path.join(exportDir, 'pins.json');
    const policyDest = path.join(exportDir, 'policy.json');
    const reportDest = path.join(exportDir, 'export-report.json');

    copyFileSync(stagedImagePath, imageDest);
    copyFileSync(stagedPinsPath, pinsDest);
    copyFileSync(stagedPolicyPath, policyDest);
    writeJson(reportDest, stagedReport);

    // 2. Mount the refreshed image via @knolo/mcp stdio inside workRoot/consumer,
    //    execute a real query, and record verified + tamper-rejected receipt snapshots.
    const consumerDir = path.join(workRoot, 'consumer');
    const auditDir = path.join(consumerDir, 'audit');
    const mcpConfigPath = path.join(consumerDir, 'knolo-mcp.json');
    mkdirSync(auditDir, { recursive: true });
    const consumerEnv = isolatedEnv(consumerDir);

    run(
      cliBin,
      [
        'mount',
        'add',
        `sha256:${stagedSkillPin.sha256}`,
        '--path',
        imageDest,
        '--policy',
        policyDest,
        '--config',
        mcpConfigPath,
        '--id',
        'skills',
        '--agent',
        'verifier',
        '--audit-dir',
        auditDir,
      ],
      consumerEnv
    );

    const query = 'buildDefinition externalParameters builder';
    const payload = await queryViaMcp(mcpConfigPath, consumerEnv, query);
    const hits = payload.hits ?? [];
    assert.ok(hits.length > 0, `expected MCP search hits for "${query}"`);
    const receiptId =
      payload.receipts?.[0]?.receiptId ?? hits[0]?.receiptId ?? '';
    assert.match(
      receiptId,
      /^qr_[a-f0-9]{24}$/,
      'expected valid qr_ receiptId'
    );

    const receiptBundlePath = path.join(exportDir, 'search.receipt.json');
    rmSync(receiptBundlePath, { force: true });
    run(
      cliBin,
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        mcpConfigPath,
        '--redact',
        '--out',
        receiptBundlePath,
      ],
      consumerEnv
    );

    const verifyRun = run(
      cliBin,
      ['receipt', 'verify', receiptBundlePath, '--pack', imageDest],
      consumerEnv
    );
    const verifyReport = JSON.parse(verifyRun.stdout);
    assert.equal(verifyReport.ok, true, 'receipt verify must pass');
    assert.equal(verifyReport.integrity, 'record-and-replay');
    assert.equal(verifyReport.redactedCaller, true);
    assert.equal(verifyReport.decision, 'allow');
    writeJson(path.join(exportDir, 'search.verify.json'), verifyReport);

    const citeRun = run(
      cliBin,
      ['receipt', 'cite', receiptBundlePath, '--pack', imageDest],
      consumerEnv
    );
    const citeReport = JSON.parse(citeRun.stdout);
    assert.equal(citeReport.version, 'knolo-verified-answer-v1');
    assert.equal(citeReport.pack.byteSha256, stagedSkillPin.sha256);
    assert.equal(citeReport.pack.stateRoot, stagedSkillPin.stateRoot);
    writeJson(path.join(exportDir, 'search.cite.json'), citeReport);

    // Tamper evidence: altering a query plan term must fail closed with exit 1 and mismatch error.
    const tamperedPath = path.join(consumerDir, 'tampered.receipt.json');
    const tamperedBundle = JSON.parse(readFileSync(receiptBundlePath, 'utf8'));
    if (
      tamperedBundle.receipt?.queryResult?.plan?.textQuery?.terms?.length > 0
    ) {
      tamperedBundle.receipt.queryResult.plan.textQuery.terms[0].text =
        'tamperedterm';
    } else {
      tamperedBundle.receipt.queryResult.plan.search = 'tamperedterm';
    }
    writeJson(tamperedPath, tamperedBundle);

    const tamperedRun = run(
      cliBin,
      ['receipt', 'verify', tamperedPath, '--pack', imageDest],
      consumerEnv,
      true
    );
    const tamperedError = assertTamperRejected(
      tamperedRun,
      /Receipt bundle query result mismatch: V5 query result root mismatch\./,
      'tampered receipt query plan'
    );
    writeJson(path.join(exportDir, 'search.verify-tampered.json'), {
      ok: false,
      exitCode: tamperedRun.status,
      error: tamperedError,
    });

    console.log(
      `\nRefreshed and verified:\n${JSON.stringify(
        {
          ok: true,
          mode: 'refresh',
          image: 'verification/skills.v5',
          byteSha256: stagedSkillPin.sha256,
          stateRoot: stagedSkillPin.stateRoot,
          sourceDigest: stagedSkillPin.sourceDigest,
          bytes: stagedReport.images[0].bytes,
          chunks: stagedReport.images[0].chunks,
          receiptId,
          bundleSha256: citeReport.bundleSha256,
          tamperedExitCode: tamperedRun.status,
        },
        null,
        2
      )}`
    );
  }
} finally {
  rmSync(workRoot, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 100,
  });
}
