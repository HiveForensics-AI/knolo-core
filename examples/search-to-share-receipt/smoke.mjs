import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

test('search-to-share redaction walkthrough verifies --redact and rejects hidden queries', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(here, 'walkthrough.mjs')],
    {
      cwd: repoRoot,
      encoding: 'utf8',
    }
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.redaction.unredactedHasCaller, true);
  assert.equal(summary.redaction.redactedCallerOmitted, true);
  assert.equal(summary.redaction.redactedDigestOmitted, true);
  assert.equal(
    summary.redaction.retainedQuery,
    'enterprise refund review 30 calendar days'
  );
  assert.equal(summary.verifyReport.ok, true);
  assert.equal(summary.verifyReport.redactedCaller, true);
  assert.equal(summary.verifyReport.integrity, 'record-and-replay');
  assert.equal(summary.citeObject.version, 'knolo-verified-answer-v1');
  assert.equal(summary.hiddenQueryRejected.length, 3);
  for (const failure of summary.hiddenQueryRejected) {
    assert.notEqual(failure.verifyExitCode, 0);
    assert.ok(failure.error.length > 0);
  }
});

test('README warns not to share a redacted receipt when the question itself is private', () => {
  const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
  assert.match(
    readme,
    /if the question.*is private, do not share the receipt/i
  );
  assert.match(readme, /--redact/);
  assert.match(readme, /queryResult\.plan/);
});
