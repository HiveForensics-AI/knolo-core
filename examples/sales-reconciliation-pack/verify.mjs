// Verify the pinned image and a replayable local query receipt.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tools = process.env.KNOLO_TOOLS;
if (!tools || !path.isAbsolute(tools)) {
  throw new Error('Set KNOLO_TOOLS to an absolute isolated tool directory.');
}
const modules = path.join(tools, 'node_modules', '@knolo');
const core = await import(pathToFileURL(path.join(modules, 'core', 'dist', 'index.js')).href);
const cli = path.join(modules, 'cli', 'bin', 'knolo.mjs');
const dir = path.join(here, 'verification');
const imagePath = path.join(dir, 'skills.v5');
const bytes = readFileSync(imagePath);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(path.join(dir, 'pins.json'), 'utf8'));
const policy = JSON.parse(readFileSync(path.join(dir, 'policy.json'), 'utf8'));
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(sha256, pins.scopes.skills.sha256);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot);

const query = 'FROM chunk SEARCH "currency" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, query);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image, queryResult, policy, 'box:reader', 'query'
);
assert.ok(authorization.allowedHits.length > 0, 'expected currency evidence');
const receiptId = 'qr_' + randomBytes(12).toString('hex');
const body = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: new Date().toISOString(),
  imageId: 'skills',
  byteSha256: sha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'sales-review-demo', runId: 'synthetic-local-query' },
  query,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 0,
  queryResult,
  authorization,
  returned: [{ objectId: authorization.allowedHits[0].objectId, start: 0, end: 120 }],
};
const receipt = {
  ...body,
  recordDigest: core.digestDomain('openclaw-query-receipt', core.canonicalCbor(body)),
};
const temp = mkdtempSync(path.join(os.tmpdir(), 'knolo-sales-receipt-'));
writeFileSync(path.join(temp, receiptId + '.json'), JSON.stringify(receipt));
const bundle = path.join(temp, 'search.receipt.json');
function run(args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}
const exported = run(['receipt', 'export', receiptId, '--audit-dir', temp,
  '--policy', path.join(dir, 'policy.json'), '--redact', '--out', bundle]);
assert.equal(exported.status, 0, exported.stderr);
const verified = run(['receipt', 'verify', bundle, '--pack', imagePath]);
assert.equal(verified.status, 0, verified.stderr);
assert.equal(JSON.parse(verified.stdout).ok, true);
const cited = run(['receipt', 'cite', bundle, '--pack', imagePath]);
assert.equal(cited.status, 0, cited.stderr);
assert.equal(JSON.parse(cited.stdout).pack.stateRoot, image.stateRoot);
const tampered = JSON.parse(readFileSync(bundle, 'utf8'));
tampered.receipt.queryResult.plan.terms = ['nonexistentterm'];
const bad = path.join(temp, 'tampered.json');
writeFileSync(bad, JSON.stringify(tampered));
assert.notEqual(run(['receipt', 'verify', bad, '--pack', imagePath]).status, 0);
console.log(JSON.stringify({ ok: true, sha256, stateRoot: image.stateRoot,
  tamperedRejected: true, receipt: bundle }, null, 2));
