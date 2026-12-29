// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { audit, prepare } from './review.mjs';

async function fixture(t) {
  const temp = await mkdtemp(join(tmpdir(), 'knolo-desk-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const dir = join(temp, 'review batch');
  return { dir, rows: await prepare(dir) };
}

test('pre-label only one exact rule, including its final minute', async (t) => {
  const { dir, rows } = await fixture(t);
  assert.deepEqual(
    rows.map((r) => r.predictions[0]?.result[0].value.choices[0] ?? null),
    ['Supported', 'Contradicted', 'Supported', null, null, null]
  );
  assert.equal(
    rows.some((r) => 'annotations' in r),
    false
  );
  assert.equal(rows[0].data.receipt, rows[1].data.receipt);
  assert.equal(new Set(rows.map((r) => r.data.receipt)).size, 5);
  assert.match(rows[3].data.evidence, /partial/);
  assert.match(rows[4].data.evidence, /Multiple/);
  assert.match(rows[5].data.evidence, /No matching/);
  assert.deepEqual(
    await audit(dir, []),
    rows.map((row) => ({
      case_id: row.data.case_id,
      status: 'pending',
      verdict: null,
    }))
  );
  await assert.rejects(prepare(dir), { code: 'EEXIST' });
});

test('use case IDs and reviews even when predictions and row order change', async (t) => {
  const { dir, rows } = await fixture(t);
  const vote = (choice) => ({
    result: [
      {
        type: 'choices',
        from_name: 'verdict',
        to_name: 'reply',
        value: { choices: [choice] },
      },
    ],
  });
  const yes = vote('Supported');
  const no = vote('Contradicted');
  const skip = { was_cancelled: true, result: [] };
  const votes = [[yes, skip], [yes], [skip], [no, no], [yes, yes, no], []];
  const exported = rows
    .map(({ data }, i) => ({ data, annotations: votes[i] }))
    .reverse();
  exported[4].predictions = [yes];
  const report = await audit(dir, exported);
  assert.deepEqual(
    report.map((r) => r.status),
    [
      'agreed',
      'overridden',
      'pending',
      'reviewed after abstention',
      'disputed',
      'pending',
    ]
  );
  assert.deepEqual(
    report.map((r) => r.verdict),
    ['Supported', 'Supported', null, 'Contradicted', null, null]
  );
  const row = exported[0];
  await assert.rejects(audit(dir, [row, row]), /duplicate/);
  await assert.rejects(
    audit(dir, [{ data: { case_id: 'unseen' } }]),
    /Unknown/
  );
  await assert.rejects(
    audit(dir, [{ ...row, annotations: [vote('other')] }]),
    /Invalid verdict/
  );
  const invalid = { ...yes, was_cancelled: 'false' };
  await assert.rejects(
    audit(dir, [{ ...row, annotations: [invalid] }]),
    /cancellation flag/
  );
  await assert.rejects(
    audit(dir, [{ ...row, annotations: [{ result: [] }] }]),
    /one review result/
  );
});

test('reject edits to displayed inputs and mispaired or altered receipts', async (t) => {
  const { dir, rows } = await fixture(t);
  const [first, , other] = rows;
  for (const field of [
    'answer',
    'evidence',
    'request',
    'receipt',
    'state_root',
  ]) {
    const data = { ...first.data, [field]: 'changed' };
    await assert.rejects(
      audit(dir, [{ data, annotations: [] }]),
      /Changed review context/
    );
  }
  const path = join(dir, 'tasks.json');
  const before = await readFile(path);
  first.data.receipt = other.data.receipt;
  await writeFile(path, JSON.stringify(rows));
  await assert.rejects(audit(dir, []), /Wrong receipt/);
  await writeFile(path, before);
  const record = join(dir, 'audit', other.data.receipt + '.json');
  const saved = JSON.parse(await readFile(record, 'utf8'));
  await writeFile(record, JSON.stringify({ ...saved, query: 'changed' }));
  await assert.rejects(audit(dir, []), /receipt digest mismatch/i);
});
