// Mount verification/skills.v5 locally, query it, export a caller-redacted
// knolo-receipt-bundle-v1, verify it, and confirm a tampered bundle fails.
// Usage: node examples/rust-async-reliability-pack/verify.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

const publishReport = core.checkKnowledgePublishV5(bytes, {
  license: 'Apache-2.0',
});
assert.equal(publishReport.ok, true, 'publish check must pass');

const expression = 'FROM chunk SEARCH "MutexGuard" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
assert.ok(authorization.allowedHits.length > 0, 'expected MutexGuard hit');

const hit = authorization.allowedHits[0];
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId: 'qr_0a1b2c3d4e5f60718293a4b5',
  createdAt: '2026-12-13T07:30:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  query: expression,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 2,
  queryResult,
  authorization,
  returned: [{ objectId: hit.objectId, start: 0, end: 80 }],
};

const bundle = {
  version: 'knolo-receipt-bundle-v1',
  type: 'openclaw-knolo-query-v1',
  pack: {
    byteSha256,
    stateRoot: image.stateRoot,
  },
  principal: 'box:reader',
  policy,
  redacted: { caller: true },
  receipt: receiptBody,
};

const report = core.verifyKnoloReceiptBundleV1(bundle, bytes);
assert.equal(report.ok, true);
assert.equal(report.decision, 'allow');
assert.equal(report.redactedCaller, true);

writeFileSync(
  path.join(verifyDir, 'search.receipt.json'),
  `${JSON.stringify(bundle, null, 2)}\n`
);

// Negative test: tampering with the match summary must fail verification.
const tampered = structuredClone(bundle);
tampered.receipt.match = 'none';
assert.throws(
  () => core.verifyKnoloReceiptBundleV1(tampered, bytes),
  /match does not agree with its result/
);

console.log(
  JSON.stringify(
    {
      verify: report,
      tamperRejected: true,
    },
    null,
    2
  )
);
