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

test('reports all broken links once with source line numbers across files', () => {
  const result = audit(
    [
      '# Guide',
      '[file](missing.md) and [local](#absent)',
      '',
      '[remote](docs/other.md#unknown)',
    ].join('\r\n'),
    { 'docs/other.md': '# Usage\n[back](../README.md#missing)\n' }
  );
  assert.equal(result.status, 1, result.stderr);
  assert.doesNotMatch(result.stdout, /audit passed/);
  // Directory traversal order can vary between filesystems.
  assert.deepEqual(
    result.stderr.trimEnd().split(/\r?\n/).sort(),
    [
      'README.md:2: missing target missing.md',
      'README.md:2: missing anchor #absent',
      'README.md:4: missing anchor docs/other.md#unknown',
      `${path.join('docs', 'other.md')}:2: missing anchor ../README.md#missing`,
    ].sort()
  );
});

test('reports invalid percent encoding and continues checking local links', () => {
  const result = audit(
    [
      '[path](bad%ZZ.md)',
      '[fragment](#%C3)',
      '[valid](a%20b.md#%75sage)',
      '[external](https://example.com/bad%ZZ) ![image](bad%ZZ.png)',
      '[later](#absent)',
    ].join('\n'),
    { 'a b.md': '# Usage\n' }
  );
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(result.stderr.trimEnd().split(/\r?\n/), [
    'README.md:1: invalid percent encoding bad%ZZ.md',
    'README.md:2: invalid percent encoding #%C3',
    'README.md:5: missing anchor #absent',
  ]);
});
