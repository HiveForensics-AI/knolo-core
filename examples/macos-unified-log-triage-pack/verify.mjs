// Query the pack's public guidance, export a local receipt, verify it, and cite it.
// Usage: node examples/macos-unified-log-triage-pack/verify.mjs
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const generatedArtifacts = new Set([
  'search.receipt.json',
  'search.verify.json',
  'search.cite.json',
]);
const coreUrl = pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href;
const core = await import(coreUrl);

function runCli(args, cwd) {
  const result = spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return result;
}

function ensureVerificationDirectory() {
  try {
    const info = lstatSync(verifyDir);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error(`Refusing non-directory verification path: ${verifyDir}`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    mkdirSync(verifyDir);
  }
}

function assertReplaceableArtifact(name) {
  if (!generatedArtifacts.has(name)) {
    throw new Error(`Undeclared generated artifact: ${name}`);
  }

  const target = path.join(verifyDir, name);
  try {
    const info = lstatSync(target);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`Refusing unexpected artifact path: ${target}`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function replaceGeneratedArtifact(name, contents) {
  assertReplaceableArtifact(name);
  const target = path.join(verifyDir, name);
  try {
    if (readFileSync(target).equals(contents)) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const temporary = path.join(
    verifyDir,
    `.${name}.${process.pid}.${randomUUID()}.tmp`
  );
  let descriptor;
  let temporaryCreated = false;
  try {
    descriptor = openSync(temporary, 'wx', 0o644);
    temporaryCreated = true;
    writeFileSync(descriptor, contents);
    const openedDescriptor = descriptor;
    descriptor = undefined;
    closeSync(openedDescriptor);
    renameSync(temporary, target);
  } finally {
    try {
      if (descriptor !== undefined) closeSync(descriptor);
    } finally {
      if (temporaryCreated) rmSync(temporary, { force: true });
    }
  }
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 SHA-256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

// Public, non-sensitive query used only to demonstrate replay against this pack.
const expression = 'FROM chunk SEARCH "Unified Logging" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
assert.ok(authorization.allowedHits.length > 0, 'expected a pack guidance hit');

const hit = authorization.allowedHits[0];
const receiptId = `qr_${createHash('sha256')
  .update(`${byteSha256}:${expression}`)
  .digest('hex')
  .slice(0, 24)}`;
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-20T00:00:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: {
    agentId: 'macos-log-triage-demo',
    runId: 'synthetic-guidance-query',
  },
  query: expression,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 1,
  queryResult,
  authorization,
  returned: [{ objectId: hit.objectId, start: 0, end: 120 }],
};
const rawReceipt = {
  ...receiptBody,
  recordDigest: core.digestDomain(
    'openclaw-query-receipt',
    core.canonicalCbor(receiptBody)
  ),
};

const tempDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-macos-log-verify-'));
try {
  const auditDir = path.join(tempDir, 'audit');
  const bundleOut = path.join(tempDir, 'search.receipt.json');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(
    path.join(auditDir, `${receiptId}.json`),
    `${JSON.stringify(rawReceipt, null, 2)}\n`
  );

  const exported = runCli(
    [
      'receipt',
      'export',
      receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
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

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);

  const outputs = new Map([
    ['search.receipt.json', readFileSync(bundleOut)],
    ['search.verify.json', Buffer.from(`${JSON.stringify(verifyReport, null, 2)}\n`)],
    ['search.cite.json', Buffer.from(`${JSON.stringify(citeReport, null, 2)}\n`)],
  ]);
  ensureVerificationDirectory();
  for (const name of outputs.keys()) assertReplaceableArtifact(name);
  for (const [name, contents] of outputs) {
    replaceGeneratedArtifact(name, contents);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        query: expression,
        byteSha256,
        stateRoot: image.stateRoot,
        receiptId,
        verifyOk: verifyReport.ok,
        integrity: verifyReport.integrity,
        citeVersion: citeReport.version,
        queryPublic: true,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
