import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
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

test('checks nested parentheses without consuming a title or the next link', () => {
  const files = {
    'docs/Guide(v2(beta)).md': '# Setup\n',
    'docs/with spaces).md': '# Overview\n',
  };
  const result = audit([
    '[guide](docs/Guide(v2(beta)).md#setup "What (changed)?")',
    '[other](<docs/with spaces).md#overview>)[next](docs/Guide(v2(beta)).md)',
    '![image](missing(v2).png) [web](https://example.com/a(b))',
  ].join('\n'), files);
  assert.equal(result.status, 0, result.stderr);
});

test('a prefix file cannot hide a missing destination or a broken fragment', () => {
  const files = {'docs/Guide(v2': '', 'docs/Guide(v2).md': '# Setup\n'};
  const missing = audit('[guide](docs/Guide(v2).mdx)', files);
  assert.notEqual(missing.status, 0);
  assert.ok(missing.stderr.includes('missing target docs/Guide(v2).mdx'));

  const broken = audit('[guide](docs/Guide(v2).md#typo)', files);
  assert.notEqual(broken.status, 0);
  assert.ok(broken.stderr.includes('missing anchor docs/Guide(v2).md#typo'));
});

test('escaped parentheses are literal filename characters', () => {
  const result = audit(
    '[open](left\\(part.md) [close](right\\)part.md) [encoded](left%28part.md)',
    {'left(part.md': '', 'right)part.md': ''}
  );
  assert.equal(result.status, 0, result.stderr);
});

test('a linked heading uses the visible label, not the destination suffix', () => {
  const result = audit(
    '# Read [guide](Guide(v2).md) now\n[here](#read-guide-now)',
    {'Guide(v2).md': '# Guide\n'}
  );
  assert.equal(result.status, 0, result.stderr);
});

test('preserves linked badge labels and escaped quotes in titles', () => {
  const result = audit(
    '# See [![badge](badge.svg)](guide.md) and [plan](plan(v1).md "the \\"plan\\"")\n' +
      '[here](#see-badge-and-plan)',
    {'guide.md': '', 'plan(v1).md': ''}
  );
  assert.equal(result.status, 0, result.stderr);
});

test('continues checking a broken link immediately after a nested destination', () => {
  const result = audit(
    '[guide](docs/(v1).md)[next](missing.md)',
    {'docs/(v1).md': ''}
  );
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes('missing target missing.md'));
});
