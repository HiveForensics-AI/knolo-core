import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, csv } from './diff.mjs';

function manifest(ids, redact = true) {
  const entries = [...ids].map(char => {
    const receiptId = 'qr_' + char.repeat(24);
    return {
      receiptId, file: receiptId + '.receipt.json', type: 'openclaw-knolo-query-v1',
      bundleSha256: 'sha256-' + char.repeat(64), redactedCaller: redact,
      principal: 'sensitive-example', imageId: 'sensitive-image',
    };
  });
  return { version: 'knolo-receipt-export-manifest-v1', auditDir: 'sensitive-folder',
    entries, exportedCount: entries.length, skippedCount: 0, skipped: [], redactedCaller: redact };
}

test('sorts IDs and distinguishes all changes', () => {
  const after = manifest('dcb');
  after.entries[2].bundleSha256 = 'sha256-' + 'e'.repeat(64);
  const result = compare(manifest('bca'), after);
  assert.deepEqual(result.rows.map(r => r.status), ['missing','changed','unchanged','added']);
  assert.deepEqual(result.counts, { missing: 1, changed: 1, unchanged: 1, added: 1, incomparable: 0 });
  assert.doesNotMatch(JSON.stringify(result) + csv(result), /sensitive|sha256/);
});
test('redaction change preserves membership and blocks comparison', () => {
  const r = compare(manifest('ab'), manifest('bc', false));
  assert.deepEqual(r.rows.map(row => row.status), ['missing','incomparable','added']);
  assert.equal(r.redactionChanged, true);
});
test('empty batch emits just a CSV header', () => {
  assert.equal(csv(compare(manifest(''),manifest(''))), 'receiptId,status\r\n');
});
test('rejects duplicate IDs and malformed fields', () => {
  assert.throws(() => compare(manifest('aa'),manifest('')), /duplicate/);
  for (const edit of [{receiptId:'=1+2'}, {file:'other.json'}, {bundleSha256:[]},
    {redactedCaller:false}, {type:'unsupported'}]) {
    const m = manifest('a');
    Object.assign(m.entries[0], edit);
    assert.throws(() => compare(manifest(''),m), /invalid comparison/);
  }
  for (const edit of [{exportedCount:1}, {skippedCount:2}, {version:'v2'}, {entries:null}]) {
    assert.throws(() => compare({...manifest(''),...edit},manifest('')));
  }
});
test('CLI check statuses, file paths with spaces and private data', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'receipt example '));
  t.after(() => rmSync(cwd, {recursive:true,force:true}));
  const run = () => spawnSync(process.execPath, [fileURLToPath(new URL('./diff.mjs',import.meta.url)),
    'before.json','after file.json','--check','--csv'], {cwd, encoding:'utf8'});
  writeFileSync(join(cwd,'before.json'), JSON.stringify(manifest('a')));
  const set = data => writeFileSync(join(cwd,'after file.json'), data);
  set(JSON.stringify(manifest('ab')));
  assert.equal(run().status, 0);
  assert.match(run().stdout, /,added\r\n$/);
  set(JSON.stringify(manifest('')));
  assert.equal(run().status, 1);
  set(JSON.stringify({...manifest('a'), skippedCount:1, skipped:[{file:'sensitive-file',reason:'non-json'}]}));
  const skipped = run();
  assert.equal(skipped.status, 1);
  assert.doesNotMatch(skipped.stdout + skipped.stderr, /sensitive/);
  set('sensitive-broken-json');
  const broken = run();
  assert.equal(broken.status, 2);
  assert.equal(broken.stdout, '');
  assert.doesNotMatch(broken.stderr, /sensitive/);
});
test('check mode differentiates changed hashes, changed redaction and invalid input', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'knolo-diff-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('./diff.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  const save = data => writeFileSync(join(cwd, 'current.json'), JSON.stringify(data));
  const args = ['base.json', 'current.json'];
  writeFileSync(join(cwd, 'base.json'), JSON.stringify(manifest('abc')));
  save(manifest('cba'));
  assert.equal(run(...args, '--check').status, 0);
  const update = manifest('abc');
  update.entries[0].bundleSha256 = 'sha256-' + '9'.repeat(64);
  save(update);
  const normal = run(...args);
  assert.equal(normal.status, 0);
  assert.equal(JSON.parse(normal.stdout).counts.changed, 1);
  assert.equal(run(...args, '--check').status, 1);
  save(manifest('abc', false));
  const redacted = run(...args, '--check');
  assert.equal(redacted.status, 1);
  assert.equal(JSON.parse(redacted.stdout).counts.incomparable, 3);
  save(manifest('aab'));
  const duplicate = run(...args, '--csv');
  assert.equal(duplicate.status, 2);
  assert.equal(duplicate.stdout, '');
  assert.match(duplicate.stderr, /duplicate/);
  assert.equal(run(...args, '--other').status, 2);
  assert.equal(run('no-file.json', 'current.json').status, 2);
});
test('ten thousand entries are stable across reorderings', () => {
  const batch = manifest('');
  const template = manifest('a').entries[0];
  for (let i = 0; i < 10000; i++) {
    const receiptId = 'qr_' + i.toString(16).padStart(24, '0');
    batch.entries.push({ ...template, receiptId, file: receiptId + '.receipt.json' });
  }
  batch.exportedCount = batch.entries.length;
  const output = compare(batch, { ...batch, entries: batch.entries.slice().reverse() });
  assert.equal(output.counts.unchanged, 10000);
  assert.equal(output.rows.length, 10000);
  assert.equal(csv(output).split('\r\n').length, 10002);
  assert.deepEqual(output.rows.map(item => item.receiptId), batch.entries.map(item => item.receiptId));
});
test('a report never includes skipped filenames, principal, raw digest or query terms', () => {
  const before = manifest('a');
  const after = manifest('a');
  after.skippedCount = 1;
  after.skipped.push({ file: 'sensitive-example.csv', reason: 'non-json' });
  after.entries[0].query = 'sensitive-text';
  const result = compare(before, after);
  assert.deepEqual(result.skipped, { before: 0, after: 1 });
  assert.equal(csv(result), 'receiptId,status\r\nqr_' + 'a'.repeat(24) + ',unchanged\r\n');
  assert.doesNotMatch(JSON.stringify(result), /sensitive|sha256|query|principal|imageId|auditDir/);
});
