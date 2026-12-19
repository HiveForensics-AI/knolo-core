// Offline checks for the committed pack. No build and no network.
// Usage: node --test examples/numeric-traps-pack/check.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkAll, claimsIn, skillFiles } from './claims.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const dir = path.join(here, 'verification');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const image = path.join(dir, 'skills.v5');
const pin = JSON.parse(readFileSync(path.join(dir, 'pins.json'), 'utf8')).scopes
  .skills;

function knolo(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
  return { status: result.status, out: (result.stdout + result.stderr).trim() };
}

test('every claim in the notes is what this Node actually returns', () => {
  const results = checkAll();
  const wrong = results.filter((claim) => claim.expected !== claim.actual);
  assert.deepEqual(
    wrong.map(
      (c) =>
        `${c.file}:${c.line} ${c.expression} says ${c.expected}, got ${c.actual}`
    ),
    []
  );
  assert.ok(results.length >= 100, `only ${results.length} claims`);
});

test('every skill carries runnable claims and no placeholder is left', () => {
  const files = skillFiles();
  assert.equal(files.length, 6);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.ok(claimsIn(text).length >= 10, `${file} has too few claims`);
    assert.doesNotMatch(text, / \/\/ \?$/mu, `${file} has an unfilled claim`);
  }
});

test('the committed image matches its pin and verifies', () => {
  const sha = createHash('sha256').update(readFileSync(image)).digest('hex');
  assert.equal(sha, pin.sha256);
  const verified = knolo('verify', image);
  assert.equal(verified.status, 0, verified.out);
  assert.equal(JSON.parse(verified.out).stateRoot, pin.stateRoot);
  const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
  assert.ok(readme.includes(pin.sha256), 'README pin is current');
  assert.ok(readme.includes(pin.stateRoot), 'README state root is current');
});

test('the recorded receipt verifies and cites against the committed image', () => {
  const bundle = path.join(dir, 'search.receipt.json');
  const verified = knolo('receipt', 'verify', bundle, '--pack', image);
  assert.equal(verified.status, 0, verified.out);
  const report = JSON.parse(verified.out);
  assert.equal(report.ok, true);
  assert.equal(report.byteSha256, pin.sha256);
  assert.equal(report.redactedCaller, true);

  const cited = knolo('receipt', 'cite', bundle, '--pack', image);
  assert.equal(cited.status, 0, cited.out);
  assert.deepEqual(
    JSON.parse(cited.out),
    JSON.parse(readFileSync(path.join(dir, 'verified-answer.json'), 'utf8'))
  );
});

test('a flipped image byte and edited receipt fields are rejected', () => {
  const rejected = JSON.parse(
    readFileSync(path.join(dir, 'search.verify-rejected.json'), 'utf8')
  ).rejected;
  assert.match(rejected.imageByteFlipped, /pack byte digest mismatch/);
  assert.match(rejected.queryTextEdited, /query text does not match its plan/);
  assert.match(rejected.matchEdited, /match does not agree/);

  // Repeat the byte flip here so the recorded rejection is not taken on trust.
  const work = mkdtempSync(path.join(tmpdir(), 'numeric-traps-check-'));
  try {
    const bytes = readFileSync(image);
    bytes[bytes.length - 5] ^= 1;
    const flipped = path.join(work, 'flipped.v5');
    writeFileSync(flipped, bytes);
    const result = knolo(
      'receipt',
      'verify',
      path.join(dir, 'search.receipt.json'),
      '--pack',
      flipped
    );
    assert.notEqual(result.status, 0);
    assert.match(result.out, /pack byte digest mismatch/);
  } finally {
    rmSync(work, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
  }
});

test('every skill has front matter and the pack carries no private data', () => {
  const skillsDir = path.join(here, 'skills');
  const names = readdirSync(skillsDir).sort();
  assert.equal(names.length, 6);
  for (const name of names) {
    const text = readFileSync(path.join(skillsDir, name, 'SKILL.md'), 'utf8');
    assert.match(
      text,
      new RegExp(`^---\\nname: ${name}\\ndescription: .+\\n---\\n`)
    );
  }
  const files = [];
  (function walk(folder) {
    for (const entry of readdirSync(folder)) {
      const full = path.join(folder, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (!entry.endsWith('.v5')) files.push(full);
    }
  })(here);
  const home = process.env.USERPROFILE || process.env.HOME || '';
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(
      text,
      /AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|BEGIN [A-Z ]*PRIVATE KEY/,
      file
    );
    assert.doesNotMatch(
      text,
      /[A-Za-z]:\\\\|\/Users\/|\/home\//,
      `${file} holds an absolute path`
    );
    if (home.length > 3)
      assert.ok(!text.includes(home), `${file} names a home folder`);
  }
  const report = JSON.parse(
    readFileSync(path.join(dir, 'export-report.json'), 'utf8')
  );
  assert.deepEqual(report.findings, []);
  assert.equal(report.license, 'Apache-2.0');
});
