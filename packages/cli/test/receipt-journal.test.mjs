import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runReceiptCli } from '../bin/receipt.mjs';
import { verifyReceiptJournal } from '../bin/receipt-journal.mjs';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = canonicalize(value[key]);
    }
    return sorted;
  }
  return value;
}

async function writeJournaledReceipt(auditDir, receiptId, createdAt, prev) {
  const receipt = {
    version: 'openclaw-knolo-query-v1',
    receiptId,
    createdAt,
  };
  const bytes = Buffer.from(`${JSON.stringify(receipt)}\n`);
  await writeFile(path.join(auditDir, `${receiptId}.json`), bytes);
  const body = {
    version: 'knolo-receipt-journal-v1',
    seq: prev ? prev.seq + 1 : 0,
    kind: 'receipt',
    receiptId,
    receiptSha256: sha256(bytes),
    prevEntrySha256: prev ? prev.entrySha256 : null,
    recordedAt: createdAt,
  };
  const entry = {
    ...body,
    entrySha256: sha256(JSON.stringify(canonicalize(body))),
  };
  await writeFile(
    path.join(auditDir, 'journal.jsonl'),
    `${prev ? `${JSON.stringify(canonicalize(prev))}\n` : ''}${JSON.stringify(canonicalize(entry))}\n`
  );
  return entry;
}

test('journal verify accepts a chained receipt and fails after a deletion', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-journal-cli-'));
  try {
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    const first = await writeJournaledReceipt(
      auditDir,
      'qr_0123456789abcdef01234567',
      '2026-12-01T00:00:00.000Z'
    );
    await writeJournaledReceipt(
      auditDir,
      'qr_1123456789abcdef01234567',
      '2026-12-01T00:00:01.000Z',
      first
    );
    const lines = [];
    const ok = await runReceiptCli(
      ['journal', 'verify', '--audit-dir', 'audit'],
      { cwd, print: (line) => lines.push(line) }
    );
    assert.equal(ok.ok, true);
    await rm(path.join(auditDir, 'qr_0123456789abcdef01234567.json'));
    await assert.rejects(
      () =>
        runReceiptCli(['journal', 'verify', '--audit-dir', 'audit'], {
          cwd,
          print: () => {},
        }),
      /missing/
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('journal migrate builds a chain from existing receipts', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-journal-migrate-'));
  try {
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    await writeFile(
      path.join(auditDir, 'qr_0123456789abcdef01234567.json'),
      `${JSON.stringify({
        receiptId: 'qr_0123456789abcdef01234567',
        createdAt: '2026-12-01T00:00:00.000Z',
      })}\n`
    );
    const migrated = await runReceiptCli(
      ['journal', 'migrate', '--audit-dir', 'audit'],
      { cwd, print: () => {} }
    );
    assert.equal(migrated.migrated, 1);
    const report = await verifyReceiptJournal(auditDir);
    assert.equal(report.ok, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('journal checkpoint signs the latest entry', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-journal-checkpoint-'));
  try {
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    await writeJournaledReceipt(
      auditDir,
      'qr_0123456789abcdef01234567',
      '2026-12-01T00:00:00.000Z'
    );
    const { privateKey } = generateKeyPairSync('ed25519');
    await writeFile(
      path.join(cwd, 'key.json'),
      JSON.stringify({
        privateKey: privateKey
          .export({ format: 'der', type: 'pkcs8' })
          .toString('base64'),
      })
    );
    await runReceiptCli(
      ['journal', 'checkpoint', '--audit-dir', 'audit', '--key', 'key.json'],
      { cwd, print: () => {} }
    );
    const report = await verifyReceiptJournal(auditDir);
    assert.equal(report.ok, true);
    assert.equal(report.checkpoints, 1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
