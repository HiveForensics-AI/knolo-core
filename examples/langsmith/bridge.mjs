// Keep image creation and receipt replay in Knolo. Only the evaluator needs Python.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as core from '@knolo/core';
import { runReceiptCli } from '../../packages/cli/bin/receipt.mjs';

async function prepare(configFile) {
  const dir = path.dirname(configFile);
  const auditDir = path.join(dir, 'audit');
  await mkdir(auditDir);
  const principal = 'mcp:reader';
  const agentId = 'equipment-desk';
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', principal, action: 'query', kind: 'chunk' }],
  };
  const policyPath = path.join(dir, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy), { flag: 'wx' });
  const mounts = [];
  for (const [id, note] of [
    ['before', 'Return the projector to shelf 12.'],
    ['after', 'Return the tripod to shelf 34.'],
  ]) {
    const image = core.createKnowledgeImageV5({
      policy,
      objects: [note, 'Return the headphones to shelf 56.'].map((text) => ({
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { namespace: 'equipment' },
      })),
    });
    const file = path.join(dir, id + '.v5');
    await writeFile(file, image.bytes, { flag: 'wx' });
    mounts.push({
      id,
      path: file,
      policyPath,
      principal,
      agents: [agentId],
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
    });
  }
  await writeFile(configFile, JSON.stringify({ agentId, auditDir, mounts }), {
    flag: 'wx',
  });
}

// A LangSmith score alone says nothing about which snapshot produced a row.
// Replay the audit record against the expected mount, including zero-hit results.
async function check(configFile, rows) {
  const config = JSON.parse(await readFile(configFile, 'utf8'));
  const checked = new Set();
  const images = new Map();
  for (const { mount, query, receiptId, excerpt } of rows) {
    assert(!checked.has(receiptId), 'receipt reused across rows');
    const expected = config.mounts.find((item) => item.id === mount);
    assert(expected, 'unknown evaluation mount');
    if (!images.has(mount)) {
      const bytes = await readFile(expected.path);
      images.set(mount, { bytes, image: core.mountKnowledgeImageV5(bytes) });
    }
    const { bytes, image } = images.get(mount);
    const bundle = await runReceiptCli(
      ['export', receiptId, '--config', configFile, '--redact'],
      { core, print() {} }
    );
    const report = core.verifyKnoloReceiptBundleV1(bundle, bytes);
    assert.equal(report.ok, true);
    assert.equal(report.integrity, 'record-and-replay');
    assert.equal(report.decision, 'allow');
    assert.equal(report.redactedCaller, true);
    assert.equal(report.receiptId, receiptId);
    assert.equal(report.byteSha256, expected.sha256);
    assert.equal(report.stateRoot, expected.stateRoot);
    const record = bundle.receipt;
    assert.equal(record.imageId, mount);
    assert.equal(record.query, query);
    assert.equal(record.queryResult.plan.limit, 1);
    assert.equal(record.hitCount, record.returned.length);
    assert(record.returned.length <= 1);
    const span = record.returned[0];
    let actual = null;
    if (span) {
      const obj = image.objects.find((item) => item.id === span.objectId);
      assert(obj, 'missing result object');
      actual = Buffer.from(obj.bytes.subarray(span.start, span.end)).toString(
        'utf8'
      );
    }
    assert.equal(actual, excerpt, 'scored text differs from the returned span');
    checked.add(receiptId);
  }
  assert(checked.size > 0, 'no receipts to check');
}

const [action, file] = process.argv.slice(2);
if (action === 'prepare') {
  await prepare(path.resolve(file));
} else if (action === 'check') {
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) input += chunk;
  await check(path.resolve(file), JSON.parse(input));
} else {
  throw new Error('Choose prepare or check');
}
