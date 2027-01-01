import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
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

  test(`${name} verify rejects a second prune entry for the same receipt`, async (t) => {
    const { auditDir, bytes, journal } = await fixture(t);
    await prune(auditDir);
    const receiptSha256 = createHash('sha256').update(bytes).digest('hex');
    await appendPrune(journal, [{ receiptId, receiptSha256 }]);
    const report = await verify(auditDir);
    assert.equal(report.ok, false);
    assert.match(report.firstFailure, /repeats prune/);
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
