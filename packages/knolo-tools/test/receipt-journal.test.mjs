import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createKnowledgeImageV5 } from '@knolo/core';
import {
  KnoloOpenClawService,
  checkpointReceiptJournal,
  migrateReceiptJournal,
  pruneArchivedReceipts,
  verifyReceiptJournal,
  appendRunJournalEntry,
} from '../dist/index.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function imageWith(text = 'billing note') {
  return createKnowledgeImageV5({
    actor: 'journal-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

async function setup(t, extra = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-journal-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const image = imageWith();
  const imagePath = path.join(root, 'pack.knolo');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'skills',
        path: imagePath,
        sha256: Buffer.from(image.bytes).length
          ? (await import('node:crypto'))
              .createHash('sha256')
              .update(image.bytes)
              .digest('hex')
          : '',
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'box:reader',
      },
    ],
    ...extra,
  });
  return { root, auditDir, service, caller: { agentId: 'mcp' } };
}

test('each new receipt appends one chained journal entry', async (t) => {
  const { auditDir, service, caller } = await setup(t);
  await service.search({ query: 'billing' }, caller);
  await service.search({ query: 'billing' }, caller);
  const lines = (await readFile(path.join(auditDir, 'journal.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].seq, 0);
  assert.equal(lines[0].prevEntrySha256, null);
  assert.equal(lines[1].seq, 1);
  assert.equal(lines[1].prevEntrySha256, lines[0].entrySha256);
  const report = await verifyReceiptJournal(auditDir);
  assert.equal(report.ok, true);
  assert.equal(report.entries, 2);
});

test('journal verify names the first edited or missing receipt', async (t) => {
  const { auditDir, service, caller } = await setup(t);
  const first = await service.search({ query: 'billing' }, caller);
  await service.search({ query: 'billing' }, caller);
  const receiptPath = path.join(
    auditDir,
    `${first.receipts[0].receiptId}.json`
  );
  const original = await readFile(receiptPath);
  await writeFile(receiptPath, Buffer.concat([original, Buffer.from(' ')]));
  const edited = await verifyReceiptJournal(auditDir);
  assert.equal(edited.ok, false);
  assert.match(edited.firstFailure, /digest does not match/);
  await writeFile(receiptPath, original);
  await rm(receiptPath);
  const missing = await verifyReceiptJournal(auditDir);
  assert.equal(missing.ok, false);
  assert.match(missing.firstFailure, /missing/);
});

test('maxAuditRecords archives receipts and verification still passes', async (t) => {
  const { auditDir, service, caller } = await setup(t, { maxAuditRecords: 1 });
  const first = await service.search({ query: 'billing' }, caller);
  await service.search({ query: 'billing' }, caller);
  const live = (await readdir(auditDir)).filter((name) =>
    name.endsWith('.json')
  );
  assert.equal(live.length, 1);
  const archived = await readdir(path.join(auditDir, 'archive'));
  assert.equal(archived.includes(`${first.receipts[0].receiptId}.json`), true);
  const report = await verifyReceiptJournal(auditDir);
  assert.equal(report.ok, true);
  await service.verifyReceipt(first.receipts[0].receiptId);
});

test('prune records archived receipt ids and digests', async (t) => {
  const { auditDir, service, caller } = await setup(t, { maxAuditRecords: 1 });
  const first = await service.search({ query: 'billing' }, caller);
  await service.search({ query: 'billing' }, caller);
  const pruned = await pruneArchivedReceipts(auditDir);
  assert.equal(pruned.kind, 'prune');
  assert.equal(pruned.pruned[0].receiptId, first.receipts[0].receiptId);
  const report = await verifyReceiptJournal(auditDir);
  assert.equal(report.ok, true);
  assert.deepEqual(report.pruned, [first.receipts[0].receiptId]);
});

test('signed checkpoints verify and fail after the journal changes', async (t) => {
  const { root, auditDir, service, caller } = await setup(t);
  await service.search({ query: 'billing' }, caller);
  const { privateKey } = generateKeyPairSync('ed25519');
  const keyPath = path.join(root, 'key.json');
  await writeFile(
    keyPath,
    JSON.stringify({
      privateKey: privateKey
        .export({ format: 'der', type: 'pkcs8' })
        .toString('base64'),
    })
  );
  await checkpointReceiptJournal(auditDir, keyPath);
  const ok = await verifyReceiptJournal(auditDir);
  assert.equal(ok.ok, true);
  assert.equal(ok.checkpoints, 1);
  const journal = path.join(auditDir, 'journal.jsonl');
  await writeFile(
    journal,
    `${await readFile(journal, 'utf8')}{"tamper":true}\n`
  );
  const failed = await verifyReceiptJournal(auditDir);
  assert.equal(failed.ok, false);
});

test('migrate builds a journal from existing receipts in file order', async (t) => {
  const { auditDir, service, caller } = await setup(t);
  await service.search({ query: 'billing' }, caller);
  await rm(path.join(auditDir, 'journal.jsonl'));
  const before = await verifyReceiptJournal(auditDir);
  assert.equal(before.ok, false);
  const migrated = await migrateReceiptJournal(auditDir);
  assert.equal(migrated.migrated, 1);
  const after = await verifyReceiptJournal(auditDir);
  assert.equal(after.ok, true);
});

test('concurrent writers do not fork the journal chain', async (t) => {
  const { root, auditDir } = await setup(t);
  const worker = path.join(root, 'writer.mjs');
  const toolsUrl = new URL('../dist/index.js', import.meta.url).href;
  await writeFile(
    worker,
    `import { KnoloOpenClawService } from ${JSON.stringify(toolsUrl)};
const service = await KnoloOpenClawService.create(${JSON.stringify({
      auditDir,
      mounts: [],
    })});
`
  );
  // Use the already-created service config by spawning searches through a helper
  // that imports the built package and writes via the public search API.
  const image = imageWith();
  const imagePath = path.join(root, 'pack.knolo');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const sha256 = (await import('node:crypto'))
    .createHash('sha256')
    .update(image.bytes)
    .digest('hex');
  const config = {
    auditDir,
    mounts: [
      {
        id: 'skills',
        path: imagePath,
        sha256,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'box:reader',
      },
    ],
  };
  await writeFile(
    worker,
    `import { KnoloOpenClawService } from ${JSON.stringify(toolsUrl)};
const service = await KnoloOpenClawService.create(${JSON.stringify(config)});
await service.search({ query: 'billing' }, { agentId: 'mcp' });
`
  );
  await Promise.all(
    [0, 1].map(
      () =>
        new Promise((resolve, reject) => {
          const child = spawn(process.execPath, [worker], { stdio: 'inherit' });
          child.on('exit', (code) =>
            code === 0 ? resolve() : reject(new Error(`writer exited ${code}`))
          );
        })
    )
  );
  const report = await verifyReceiptJournal(auditDir);
  assert.equal(report.ok, true, report.firstFailure);
  assert.equal(report.entries, 2);
});

test('journal records a completed run and refuses to prune a referenced receipt', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'knolo-journal-run-'));
  try {
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    const receiptId = 'qr_0123456789abcdef01234567';
    await writeFile(
      path.join(auditDir, `${receiptId}.json`),
      `${JSON.stringify({ receiptId, createdAt: '2026-12-01T00:00:00.000Z' })}\n`
    );
    await migrateReceiptJournal(auditDir);
    await appendRunJournalEntry(auditDir, {
      runId: 'run_0123456789abcdef01234567',
      runRoot: `sha256-${'ab'.repeat(32)}`,
      receiptIds: [receiptId],
      recordedAt: '2026-12-01T00:00:01.000Z',
    });
    const report = await verifyReceiptJournal(auditDir);
    assert.equal(report.ok, true, report.firstFailure);
    await mkdir(path.join(auditDir, 'archive'));
    await writeFile(
      path.join(auditDir, 'archive', `${receiptId}.json`),
      await readFile(path.join(auditDir, `${receiptId}.json`))
    );
    await rm(path.join(auditDir, `${receiptId}.json`));
    await assert.rejects(
      () => pruneArchivedReceipts(auditDir, [receiptId]),
      /referenced by a retained run/
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
