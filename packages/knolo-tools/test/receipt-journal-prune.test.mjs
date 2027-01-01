import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  appendReceiptJournalEntry,
  migrateReceiptJournal,
  pruneArchivedReceipts,
  verifyReceiptJournal,
} from '../dist/index.js';
import {
  runReceiptJournalCli,
  verifyReceiptJournal as verifyCliJournal,
} from '../../cli/bin/receipt-journal.mjs';

const receiptId = 'qr_0123456789abcdef01234567';
const otherId = 'qr_1123456789abcdef01234567';
const recordedAt = '2026-12-01T00:00:00.000Z';

async function fixture(t) {
  const auditDir = await mkdtemp(path.join(tmpdir(), 'knolo-prune-integrity-'));
  t.after(() => rm(auditDir, { recursive: true, force: true }));
  await mkdir(path.join(auditDir, 'archive'));
  const archivedPath = path.join(auditDir, 'archive', `${receiptId}.json`);
  const bytes = Buffer.from(
    JSON.stringify({ receiptId, createdAt: recordedAt })
  );
  await writeFile(archivedPath, bytes);
  await migrateReceiptJournal(auditDir);
  const journal = path.join(auditDir, 'journal.jsonl');
  const original = await readFile(journal, 'utf8');
  return { auditDir, archivedPath, bytes, journal, original };
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalize(value[key])])
    );
  }
  return value;
}

async function appendPrune(journal, items) {
  const original = await readFile(journal, 'utf8');
  const last = JSON.parse(original.trim().split('\n').at(-1));
  const body = {
    version: 'knolo-receipt-journal-v1',
    seq: last.seq + 1,
    kind: 'prune',
    pruned: items,
    prevEntrySha256: last.entrySha256,
    recordedAt,
  };
  const entrySha256 = createHash('sha256')
    .update(JSON.stringify(canonicalize(body)))
    .digest('hex');
  await writeFile(
    journal,
    `${original}${JSON.stringify({ ...body, entrySha256 })}\n`
  );
}

const implementations = [
  {
    name: 'tools',
    prune: pruneArchivedReceipts,
    verify: verifyReceiptJournal,
  },
  {
    name: 'cli',
    prune: (auditDir, ids = []) =>
      runReceiptJournalCli(
        [
          'prune',
          '--audit-dir',
          auditDir,
          ...ids.flatMap((id) => ['--receipt', id]),
        ],
        { print: () => {} }
      ),
    verify: verifyCliJournal,
  },
];

for (const { name, prune, verify } of implementations) {
  test(`${name} prune refuses changed archived bytes without deleting or appending`, async (t) => {
    const { auditDir, archivedPath, bytes, journal, original } =
      await fixture(t);
    const changed = Buffer.concat([bytes, Buffer.from(' ')]);
    await writeFile(archivedPath, changed);
    await assert.rejects(() => prune(auditDir), /digest does not match/);
    assert.deepEqual(await readFile(archivedPath), changed);
    assert.equal(await readFile(journal, 'utf8'), original);
    const failed = await verify(auditDir);
    assert.equal(failed.ok, false);

    // Restoring the original bytes permits a legitimate prune.
    await writeFile(archivedPath, bytes);
    await prune(auditDir);
    const valid = await verify(auditDir);
    assert.equal(valid.ok, true, valid.firstFailure);
    assert.deepEqual(valid.pruned, [receiptId]);
  });

  test(`${name} verify rejects hash-valid prune entry with a mismatched receipt digest`, async (t) => {
    const { auditDir, archivedPath, journal } = await fixture(t);
    await rm(archivedPath);
    await appendPrune(journal, [{ receiptId, receiptSha256: 'f'.repeat(64) }]);
    const report = await verify(auditDir);
    assert.equal(report.ok, false);
    assert.match(report.firstFailure, /prune.*digest does not match/);
  });

  test(`${name} verify rejects a prune for an unrecorded receipt`, async (t) => {
    const { auditDir, journal } = await fixture(t);
    await appendPrune(journal, [
      { receiptId: otherId, receiptSha256: 'a'.repeat(64) },
    ]);
    const report = await verify(auditDir);
    assert.equal(report.ok, false);
    assert.match(report.firstFailure, /prune.*not recorded/);
  });

  test(`${name} verify accepts identical legacy prune entries from a retried deletion`, async (t) => {
    const { auditDir, bytes, journal } = await fixture(t);
    await prune(auditDir);
    const receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    await appendPrune(journal, [{ receiptId, receiptSha256 }]);
    const report = await verify(auditDir);
    assert.equal(report.ok, true, report.firstFailure);
    assert.deepEqual(report.pruned, [receiptId]);
    await appendPrune(journal, [{ receiptId, receiptSha256: 'f'.repeat(64) }]);
    const failed = await verify(auditDir);
    assert.equal(failed.ok, false);
    assert.match(failed.firstFailure, /prune.*digest does not match/);
  });

  test(`${name} retry completes an interrupted deletion without appending a duplicate prune`, async (t) => {
    const { auditDir, bytes, journal, archivedPath } = await fixture(t);
    const receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    // Simulate a process stopping after its append but before unlink.
    await appendPrune(journal, [{ receiptId, receiptSha256 }]);
    const pending = await readFile(journal, 'utf8');
    const before = await verify(auditDir);
    assert.equal(before.ok, false);
    assert.match(before.firstFailure, /still present/);
    await prune(auditDir, [receiptId]);
    assert.equal(await readFile(journal, 'utf8'), pending);
    await assert.rejects(readFile(archivedPath), { code: 'ENOENT' });
    const after = await verify(auditDir);
    assert.equal(after.ok, true, after.firstFailure);
    // Explicit retries also succeed if deletion already completed.
    await prune(auditDir, [receiptId]);
    assert.equal(await readFile(journal, 'utf8'), pending);
  });

  test(`${name} prune combines an interrupted deletion with a new archive selection`, async (t) => {
    const { auditDir, bytes, journal, archivedPath } = await fixture(t);
    const otherPath = path.join(auditDir, 'archive', `${otherId}.json`);
    const otherBytes = Buffer.from(JSON.stringify({ receiptId: otherId }));
    await writeFile(otherPath, otherBytes);
    await appendReceiptJournalEntry(auditDir, otherId, otherBytes, recordedAt);
    const receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    await appendPrune(journal, [{ receiptId, receiptSha256 }]);
    const result = await prune(auditDir);
    assert.deepEqual(
      result.pruned.map((item) => item.receiptId),
      [otherId]
    );
    await assert.rejects(readFile(archivedPath), { code: 'ENOENT' });
    await assert.rejects(readFile(otherPath), { code: 'ENOENT' });
    const report = await verify(auditDir);
    assert.equal(report.ok, true, report.firstFailure);
    assert.equal(report.entries, 4);
    assert.deepEqual(report.pruned, [receiptId, otherId]);
  });

  test(`${name} retry resumes a partially deleted multi-receipt selection`, async (t) => {
    const { auditDir, bytes, journal, archivedPath } = await fixture(t);
    const otherPath = path.join(auditDir, 'archive', `${otherId}.json`);
    const otherBytes = Buffer.from(JSON.stringify({ receiptId: otherId }));
    await writeFile(otherPath, otherBytes);
    await appendReceiptJournalEntry(auditDir, otherId, otherBytes, recordedAt);
    await appendPrune(journal, [
      {
        receiptId,
        receiptSha256: createHash('sha256').update(bytes).digest('hex'),
      },
      {
        receiptId: otherId,
        receiptSha256: createHash('sha256').update(otherBytes).digest('hex'),
      },
    ]);
    await rm(archivedPath);
    const recorded = await readFile(journal, 'utf8');
    await prune(auditDir, [receiptId, otherId]);
    await assert.rejects(readFile(otherPath), { code: 'ENOENT' });
    assert.equal(await readFile(journal, 'utf8'), recorded);
    const report = await verify(auditDir);
    assert.equal(report.ok, true, report.firstFailure);
    assert.deepEqual(report.pruned, [receiptId, otherId]);
  });

  test(`${name} retry refuses modified bytes or a reappeared live receipt`, async (t) => {
    const { auditDir, bytes, journal, archivedPath } = await fixture(t);
    const receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    await appendPrune(journal, [{ receiptId, receiptSha256 }]);
    const pending = await readFile(journal, 'utf8');
    await writeFile(archivedPath, Buffer.concat([bytes, Buffer.from(' ')]));
    await assert.rejects(prune(auditDir), /digest does not match/);
    assert.equal(await readFile(journal, 'utf8'), pending);
    await writeFile(archivedPath, bytes);
    await writeFile(path.join(auditDir, `${receiptId}.json`), bytes);
    await assert.rejects(prune(auditDir), /still present/);
    assert.equal(await readFile(journal, 'utf8'), pending);
    assert.deepEqual(await readFile(archivedPath), bytes);
  });

  test(`${name} preserves duplicate original receipt entries with identical bytes`, async (t) => {
    const { auditDir, bytes } = await fixture(t);
    await appendReceiptJournalEntry(auditDir, receiptId, bytes, recordedAt);
    const before = await verify(auditDir);
    assert.equal(before.ok, true, before.firstFailure);
    await prune(auditDir);
    const after = await verify(auditDir);
    assert.equal(after.ok, true, after.firstFailure);
    assert.deepEqual(after.pruned, [receiptId]);
  });

  test(`${name} rejects repeated prune ids without mutating the journal`, async (t) => {
    const { auditDir, archivedPath, bytes, journal, original } =
      await fixture(t);
    await assert.rejects(
      () => prune(auditDir, [receiptId, receiptId]),
      /duplicate/i
    );
    assert.deepEqual(await readFile(archivedPath), bytes);
    assert.equal(await readFile(journal, 'utf8'), original);
  });
}
