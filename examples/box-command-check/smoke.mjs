import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const pack = join(here, 'files.v5');
const sample = join(here, 'box-0.1.2.receipt.json');
const cli = join(here, '../../packages/cli/bin/knolo.mjs');
const lock = JSON.parse(readFileSync(join(here, 'example-lock.json'), 'utf8'));
const pin = lock.packages['node_modules/@knolo/box'];
const run = (...args) =>
  JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' }));

test('saved and live receipts replay the same 0.1.2 lookup', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'box-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'fresh.json');
  const result = run(
    join(here, 'check.mjs'),
    join(here, 'example-lock.json'),
    'export',
    '--receipt',
    out
  );
  assert.equal(result.result, 'listed');
  for (const bundle of [sample, out]) {
    const proof = run(cli, 'receipt', 'verify', bundle, '--pack', pack);
    assert.equal(proof.integrity, 'record-and-replay');
    assert.equal(proof.redactedCaller, true);
    const cite = run(cli, 'receipt', 'cite', bundle, '--pack', pack);
    assert.deepEqual(cite.pack, result.citation.pack);
    if (bundle === out) assert.deepEqual(cite, result.citation);
  }
  const saved = JSON.parse(readFileSync(sample, 'utf8')).receipt;
  const fresh = JSON.parse(readFileSync(out, 'utf8')).receipt;
  assert.equal(saved.query, '0.1.2');
  assert.equal(fresh.query, saved.query);
  assert.deepEqual(fresh.returned, saved.returned);
  assert.equal(fresh.queryResult.resultRoot, saved.queryResult.resultRoot);
});

test('an older archive, a different archive and an unseen version are distinct', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'box-releases-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'package-lock.json');
  function lookup(entry, command, lockfileVersion = 3) {
    writeFileSync(
      path,
      JSON.stringify({
        lockfileVersion,
        packages: { 'node_modules/@knolo/box': entry },
      })
    );
    return run(join(here, 'check.mjs'), path, command).result;
  }
  const older = {
    version: '0.1.1',
    integrity:
      'sha512-owTinrniGmKIFSDEF5mcxr66iM3FeJpRm+3JctMdHo5gv9D0IVG45lhcRPTzuCG53Ovcv7uR2rU3lopwpTeahw==',
  };
  const newer = {
    version: '0.1.3',
    integrity:
      'sha512-HMKDePnkV/Ru6WzRnsGhjW8GcbOxyVHpSUi5M1gTnx+PgyKaqHCwyGUXD8DR5JHZiE+RB33EuQZgf+JvINesyQ==',
  };
  assert.equal(lookup(older, 'export'), 'absent');
  assert.equal(lookup(pin, 'export', 2), 'listed');
  assert.equal(lookup(pin, 'watch'), 'absent');
  assert.equal(lookup(newer, 'watch'), 'listed');
  assert.equal(
    lookup({ ...pin, integrity: newer.integrity }, 'watch'),
    'unknown'
  );
  assert.equal(lookup({ ...pin, version: '0.1.5' }, 'export'), 'unknown');
  assert.equal(
    lookup({ link: true, resolved: 'packages/box' }, 'export'),
    'unknown'
  );
});
