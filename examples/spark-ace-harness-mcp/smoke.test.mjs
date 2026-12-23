import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runSparkKnolo } from './host.mjs';
import { prepare } from './prepare.mjs';

const pins = JSON.parse(
  await readFile(new URL('../glama/pins.json', import.meta.url), 'utf8')
);
const sparkRoot = process.env.KNOLO_SPARK_ROOT;
const skip = sparkRoot
  ? false
  : 'Set KNOLO_SPARK_ROOT to the pinned SparkACEHarness checkout.';

// Replay outside the host, after the worker's mount and audit directory are gone.
async function assertReplays(receipt) {
  const { verifyKnoloReceiptBundleV1 } = await import('@knolo/core');
  const fixture = (name) => new URL('../glama/' + name, import.meta.url);
  const report = verifyKnoloReceiptBundleV1(
    {
      version: 'knolo-receipt-bundle-v1',
      type: receipt.version,
      pack: { byteSha256: pins.sha256, stateRoot: pins.stateRoot },
      principal: 'mcp:reader',
      policy: JSON.parse(await readFile(fixture('policy.json'), 'utf8')),
      redacted: null,
      receipt,
    },
    await readFile(fixture('demo.v5'))
  );
  assert.equal(report.ok, true);
  assert.equal(report.receiptId, receipt.receiptId);
  assert.equal(report.decision, 'allow');
  assert.equal(report.integrity, 'record-and-replay');
}

test('generate an isolated stdio entry without overwriting settings', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo spark '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, '示例 config');
  const { entry, mount, auditDir } = await prepare(dir);
  const read = async (name) =>
    JSON.parse(await readFile(path.join(dir, name), 'utf8'));
  const config = await read('knolo-mcp.json');
  assert.deepEqual((await read('mcp.json')).mcpServers.knolo, entry);
  assert.equal(entry.command, process.execPath);
  assert.equal(entry.exposure, 'direct');
  assert.ok(path.isAbsolute(entry.args[0]));
  assert.deepEqual(entry.args.slice(1), [
    '--config',
    path.join(dir, 'knolo-mcp.json'),
  ]);
  assert.deepEqual(config, {
    agentId: 'spark-ace-harness',
    auditDir,
    mounts: [mount],
  });
  assert.equal(mount.sha256, pins.sha256);
  assert.equal(mount.stateRoot, pins.stateRoot);
  await assert.rejects(prepare(dir), { code: 'EEXIST' });
  await assert.rejects(prepare(dir, { imagePath: mount.path }), /Provide pins/);
  assert.deepEqual(await read('knolo-mcp.json'), config);
});

test(
  'a mismatched state root exposes no tools and creates no receipt',
  { skip },
  async () => {
    const stale = { ...pins, stateRoot: 'sha256-' + '0'.repeat(64) };
    await assert.rejects(
      runSparkKnolo({ sparkRoot, pins: stale }),
      /Knolo discovery failed/
    );
  }
);

test(
  'Spark discovers Knolo, denies one search, then reads the range in the receipt',
  { skip },
  async () => {
    const { decisions, status, verify, search, get, receipt } =
      await runSparkKnolo({ sparkRoot });
    assert.deepEqual(decisions, ['deny', 'allow', 'allow', 'allow', 'allow']);
    assert.equal(status.mounts[0].status, 'ready');
    assert.equal(status.mounts[0].stateRoot, pins.stateRoot);
    assert.equal(verify.results[0].valid, true);
    assert.equal(verify.results[0].byteSha256, pins.sha256);
    assert.equal(verify.results[0].stateRoot, pins.stateRoot);
    const [hit] = search.hits;
    assert.equal(hit.imageId, 'glama-demo');
    assert.equal(hit.stateRoot, pins.stateRoot);
    for (const key of ['imageId', 'objectId', 'stateRoot', 'start', 'end']) {
      assert.equal(get[key], hit[key]);
    }
    assert.equal(get.content, hit.excerpt);
    assert.match(get.content, /within 30 days/);
    assert.match(get.content, /within 14 days/);
    assert.equal(receipt.receiptId, hit.receiptId);
    assert.equal(receipt.imageId, hit.imageId);
    assert.equal(receipt.stateRoot, pins.stateRoot);
    assert.equal(receipt.caller.agentId, 'spark-ace-harness');
    assert.equal(receipt.query, 'refunds');
    assert.equal(receipt.queryResult.resultRoot, hit.resultRoot);
    assert.deepEqual(receipt.returned, [
      { objectId: get.objectId, start: get.start, end: get.end },
    ]);
    await assertReplays(receipt);
  }
);

test(
  'a search with no hits has a receipt and skips get',
  { skip },
  async () => {
    const { decisions, search, get, receipt } = await runSparkKnolo({
      sparkRoot,
      query: 'absentexampleterm',
    });
    assert.deepEqual(decisions, ['deny', 'allow', 'allow', 'allow']);
    assert.deepEqual(search.hits, []);
    assert.equal(get, null);
    assert.equal(receipt.hitCount, 0);
    assert.equal(receipt.receiptId, search.receipts[0].receiptId);
    await assertReplays(receipt);
  }
);
