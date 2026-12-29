// Inspect sends a single search observation on stdin. Read the audit and
// the image from the fixture's trusted local config, never from a tool result.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '@knolo/core';
import { runReceiptCli } from '../../packages/cli/bin/receipt.mjs';

const configPath = process.argv[2];
const { mounts } = JSON.parse(readFileSync(configPath, 'utf8'));
assert.equal(mounts.length, 1);
const [mount] = mounts;
const { query, result } = JSON.parse(readFileSync(0, 'utf8'));
assert.equal(result.version, 1);
assert.ok(Array.isArray(result.hits));
assert.ok(Array.isArray(result.receipts));
assert.equal(result.receipts.length, 1);
const [summary] = result.receipts;
assert.match(summary.receiptId, /^qr_[a-f0-9]{24}$/u);

// Keep the unredacted bundle (and its record digest) in memory only.
const bundle = await runReceiptCli(
  ['export', summary.receiptId, '--config', configPath],
  { core, print() {} }
);
const bytes = readFileSync(mount.path);
const report = core.verifyKnoloReceiptBundleV1(bundle, bytes);
assert.equal(report.integrity, 'record-and-replay');
assert.equal(report.decision, 'allow');
assert.equal(report.principal, mount.principal);
assert.equal(report.byteSha256, mount.sha256);
assert.equal(report.stateRoot, mount.stateRoot);
const { receipt } = bundle;
assert.equal(receipt.query, query);
assert.equal(receipt.imageId, mount.id);
assert.equal(receipt.queryResult.plan.limit, 1);
const expected = {
  imageId: mount.id,
  receiptId: report.receiptId,
  stateRoot: report.stateRoot,
  match: receipt.match,
  planRoot: receipt.queryResult.planRoot,
  resultRoot: receipt.queryResult.resultRoot,
};
assert.deepEqual(summary, expected);
assert.equal(receipt.returned.length, receipt.hitCount);
assert.equal(result.hits.length, receipt.hitCount);
assert.ok(receipt.hitCount <= 1);

const [span] = receipt.returned;
if (span) {
  const image = core.mountKnowledgeImageV5(bytes);
  const object = image.objects.find((entry) => entry.id === span.objectId);
  assert.ok(object);
  const excerpt = new TextDecoder().decode(
    object.bytes.subarray(span.start, span.end)
  );
  assert.deepEqual(result.hits[0], {
    ...expected,
    ...span,
    kind: object.kind,
    excerpt,
  });
}
console.log(
  JSON.stringify({
    receipt_id: report.receiptId,
    state_root: report.stateRoot,
    object_id: span?.objectId ?? null,
    match: receipt.match,
    integrity: report.integrity,
  })
);
