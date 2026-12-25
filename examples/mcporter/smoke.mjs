import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { citeReceiptBundle } from '@knolo/tools';

const here = path.dirname(fileURLToPath(import.meta.url));
const work = await mkdtemp(path.join(tmpdir(), 'knolo mcporter-'));
try {
  const config = execFileSync(
    process.execPath,
    [path.resolve(here, '../google_adk_python/prepare-fixture.mjs'), work],
    { encoding: 'utf8' }
  ).trim();
  const {
    mounts: [mount],
  } = JSON.parse(await readFile(config, 'utf8'));
  const search = (query) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [path.join(here, 'search.mjs'), mount.id, query],
        {
          cwd: work,
          env: { ...process.env, KNOLO_MCP_CONFIG: config },
          encoding: 'utf8',
        }
      )
    );

  const { receipt, evidence } = search('enterprise refunds');
  assert.equal(
    evidence.content,
    'Annual enterprise refunds are available within 30 days.'
  );
  assert.equal(evidence.stateRoot, mount.stateRoot);
  assert.equal(evidence.imageId, mount.id);
  assert.equal(receipt.match, 'all');

  const miss = search('unlistedproduct');
  assert.equal(miss.evidence, null);
  assert.equal(miss.receipt.match, 'none');
  assert.notEqual(miss.receipt.receiptId, receipt.receiptId);

  // Replay the actual stdio query after MCPorter has closed the connection.
  const raw = execFileSync(process.execPath, [
    path.resolve(here, '../../packages/cli/bin/knolo.mjs'),
    'receipt',
    'export',
    receipt.receiptId,
    '--config',
    config,
    '--redact',
  ]);
  const bundle = JSON.parse(raw);
  const { report, answer } = citeReceiptBundle(
    bundle,
    await readFile(mount.path),
    raw
  );
  assert.equal(report.ok, true);
  assert.equal(report.receiptId, receipt.receiptId);
  assert.equal(report.redactedCaller, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(answer.pack.byteSha256, mount.sha256);
  assert.equal(answer.pack.stateRoot, mount.stateRoot);
  assert.deepEqual(bundle.receipt.returned, [
    { objectId: evidence.objectId, start: evidence.start, end: evidence.end },
  ]);
  console.log(JSON.stringify({ receiptId: report.receiptId, answer }, null, 2));
} finally {
  await rm(work, { recursive: true, force: true });
}
