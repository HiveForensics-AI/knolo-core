import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
const auditSource = path.resolve(here, '../scripts/check-doc-links.mjs');

function audit(markdown, otherFiles = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-doc-anchors-'));
  try {
    mkdirSync(path.join(root, 'scripts'));
    copyFileSync(auditSource, path.join(root, 'scripts/check-doc-links.mjs'));
    writeFileSync(path.join(root, 'README.md'), markdown);
    for (const [relativePath, content] of Object.entries(otherFiles)) {
      const full = path.resolve(root, relativePath);
      assert.ok(full.startsWith(root + path.sep));
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    return spawnSync(process.execPath, ['scripts/check-doc-links.mjs'], {
      cwd: root, encoding: 'utf8', timeout: 12000,
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('accepts same-document anchors, including repeated headings', () => {
  const result = audit([
    '# Overview',
    'See [Overview](#overview) and [second](#overview-1).',
    '## Overview',
    'Read [Details](#details).',
    '### Details',
  ].join('\n'));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Documentation link audit passed/);
});

test('uses GitHub-style double hyphens for headings with ampersands', () => {
  const result = audit('# Guide\n## Security & Privacy\nSee [security](#security--privacy).\n');
  assert.equal(result.status, 0, result.stderr);
});

test('fails on broken same-document anchor rather than silently ignoring it', () => {
  const result = audit('# Guide\nSee [missing section](#does-not-exist).\n');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing anchor #does-not-exist/);
});

test('preserves cross-document checks and ignores external URLs', () => {
  const valid = audit(
    '# Guide\nSee [other](docs/other.md#usage) and [web](https://example.com/#unknown).\n',
    {'docs/other.md': '# Usage\n'}
  );
  assert.equal(valid.status, 0, valid.stderr);
  const invalid = audit(
    '# Guide\nSee [other](docs/other.md#no-such-heading).\n',
    {'docs/other.md': '# Usage\n'}
  );
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /missing anchor docs\/other\.md#no-such-heading/);
});

test('skips both versioned documentation trees on the host filesystem', () => {
  const result = audit('[valid](docs/current.md)', {
    'docs/current.md': '# Current',
    'docs/v6/nested/archive.md': '[missing](v6-missing.md)',
    'docs/v5.5/archive.md': '[missing](v55-missing.md)',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /passed for 2 Markdown files/);
});

test('still checks similarly named paths and nested documentation trees', () => {
  const result = audit('# Guide', {
    'docs/v60/active.md': '[missing](v60-missing.md)',
    'examples/docs/v6/active.md': '[missing](example-missing.md)',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing target v60-missing\.md/);
  assert.match(result.stderr, /missing target example-missing\.md/);
});
