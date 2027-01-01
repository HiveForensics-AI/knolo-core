import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '@knolo/tools';
import { compare, project } from './compare.mjs';

const demo = fileURLToPath(new URL('../glama/', import.meta.url));
const image = await readFile(join(demo, 'demo.v5'));
const pins = JSON.parse(await readFile(join(demo, 'pins.json')));
const policyPath = join(demo, 'policy.json');
const policy = JSON.parse(await readFile(policyPath));
const principal = 'mcp:reader';
const agentId = 'sparkaceharness';

async function search(t, query, maxExcerptBytes) {
  const auditDir = await mkdtemp(join(tmpdir(), 'knolo-spark-test-'));
  t.after(() => rm(auditDir, { recursive: true, force: true }));
  const service = await KnoloOpenClawService.create({
    auditDir,
    maxExcerptBytes,
    mounts: [
      {
        id: 'demo',
        path: join(demo, 'demo.v5'),
        ...pins,
        policyPath,
        principal,
        agents: [agentId],
      },
    ],
  });
  const result = await service.search({ query }, { agentId });
  const [{ receiptId }] = result.receipts;
  const receipt = JSON.parse(
    await readFile(join(auditDir, `${receiptId}.json`))
  );
  return Buffer.from(
    JSON.stringify({
      version: 'knolo-receipt-bundle-v1',
      type: receipt.version,
      pack: { byteSha256: pins.sha256, stateRoot: pins.stateRoot },
      policy,
      principal,
      redacted: null,
      receipt,
    })
  );
}

async function pair(t) {
  const before = await search(t, 'refunds', 64);
  const after = await search(t, 'refunds OR receipt', 96);
  return { before, after, image, pins, principal };
}

test('replay the searches, send only local ordinals and half-open spans', async (t) => {
  const args = await pair(t);
  const { input, citations } = project(args);
  const spans = JSON.parse(input);
  assert.deepEqual(spans.before, [[0, 0, 64]]);
  assert.deepEqual(spans.after.sort(), [
    [0, 0, 96],
    [1, 0, 96],
  ]);
  for (const side of ['before', 'after']) {
    assert.equal(
      citations[side].bundleSha256,
      'sha256-' + createHash('sha256').update(args[side]).digest('hex')
    );
  }
  const changed = JSON.parse(args.after);
  changed.receipt.returned[0].end--;
  assert.throws(
    () => project({ ...args, after: Buffer.from(JSON.stringify(changed)) }),
    /digest/i
  );
  assert.throws(() => project({ ...args, principal: 'other' }), /principal/);
  assert.throws(
    () => project({ ...args, pins: { ...pins, sha256: '0'.repeat(64) } }),
    /pack/
  );
  assert.throws(
    () => project({ ...args, pins: { ...pins, stateRoot: 'other' } }),
    /pack/
  );
  const redacted = JSON.parse(args.before);
  redacted.redacted = { caller: true };
  delete redacted.receipt.caller;
  delete redacted.receipt.recordDigest;
  assert.throws(
    () => project({ ...args, before: Buffer.from(JSON.stringify(redacted)) }),
    /unredacted/
  );
  const empty = await search(t, 'nocontentfound', 64);
  assert.deepEqual(
    JSON.parse(project({ ...args, after: empty }).input).after,
    []
  );
});

test('project a required quote without sending its text or object ID', async (t) => {
  const args = await pair(t);
  const [{ objectId }] = JSON.parse(args.before).receipt.returned;
  const required = { objectId, start: 58, end: 60, label: 'host only' };
  const { input } = project({ ...args, required });
  assert.deepEqual(JSON.parse(input).required, [0, 58, 60]);
  assert.ok(!input.includes(objectId) && !input.includes('host only'));
  for (const bad of [
    { objectId: 'unknown' },
    { start: -1 },
    { start: 60 },
    { end: 60.5 },
    { end: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    assert.throws(
      () => project({ ...args, required: { ...required, ...bad } }),
      /required range/
    );
  }
});

const harness = process.env.SPARK_HOME;
const python = process.env.SPARK_PYTHON;
test(
  'Spark catalog, approval, execution and input/output receipts',
  {
    skip:
      !harness && !python && 'set SPARK_HOME and SPARK_PYTHON for the host run',
  },
  async (t) => {
    assert.ok(harness && python);
    const args = await pair(t);
    const run = (options) =>
      compare({ ...args, ...options }, { harness, python });
    const result = await run({});
    assert.deepEqual(result.bytes, { kept: 64, removed: 0, added: 128 });
    assert.deepEqual(result.citations, project(args).citations);
    const reversed = await run({ before: args.after, after: args.before });
    assert.deepEqual(reversed.bytes, { kept: 64, removed: 128, added: 0 });
    const disjoint = await run({ after: await search(t, 'receipt', 64) });
    assert.deepEqual(disjoint.bytes, { kept: 0, removed: 64, added: 64 });
    const more = await run({ before: await search(t, 'nocontentfound', 64) });
    assert.deepEqual(more.bytes, { kept: 0, removed: 0, added: 192 });

    // A larger response can still cut the refund deadline out of the policy.
    const before = await search(t, 'refunds', 96);
    const [{ objectId }] = JSON.parse(before).receipt.returned;
    const policyBytes = await readFile(join(demo, 'docs/refunds.md'));
    assert.equal(policyBytes.subarray(58, 65).toString(), '30 days');
    const required = { objectId, start: 58, end: 65 };
    for (const cap of [58, 64, 65]) {
      const after = await search(t, 'refunds OR receipt', cap);
      const result = await run({ before, after, required });
      assert.deepEqual(result.bytes, {
        kept: cap,
        removed: 96 - cap,
        added: cap,
        missingRequired: 65 - cap,
      });
    }
    await assert.rejects(run({ required }), /baseline/);
  }
);
