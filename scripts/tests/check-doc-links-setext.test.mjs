import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const auditSource = path.join(repositoryRoot, 'scripts/check-doc-links.mjs');
const referenceLinksSource = path.join(
  repositoryRoot,
  'scripts/markdown-reference-links.mjs'
);

function audit(markdown) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-doc-links-'));
  try {
    mkdirSync(path.join(root, 'scripts'));
    copyFileSync(auditSource, path.join(root, 'scripts/check-doc-links.mjs'));
    copyFileSync(
      referenceLinksSource,
      path.join(root, 'scripts/markdown-reference-links.mjs')
    );
    writeFileSync(path.join(root, 'README.md'), markdown);
    return spawnSync(process.execPath, ['scripts/check-doc-links.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 12_000,
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('checks links to Setext level-one and level-two headings', () => {
  const result = audit(
    [
      'Overview',
      '========',
      '',
      'Details',
      '-------',
      '',
      '[Overview](#overview) [Details](#details)',
    ].join('\n')
  );
  assert.equal(result.status, 0, result.stderr);
});

test('includes Setext headings in duplicate slug numbering with ATX headings', () => {
  const result = audit(
    ['# Overview', '', 'Overview', '========', '', '[Second](#overview-1)'].join(
      '\n'
    )
  );
  assert.equal(result.status, 0, result.stderr);
});

test('does not treat a Setext-looking code block as a heading', () => {
  const result = audit(
    ['```md', 'Overview', '========', '```', '', '[Jump](#overview)'].join(
      '\n'
    )
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing anchor #overview/);
});

test('does not treat indented code before a thematic break as a heading', () => {
  for (const codeLine of ['    Overview', '\tOverview']) {
    const result = audit([codeLine, '---', '', '[Jump](#overview)'].join('\n'));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /missing anchor #overview/);
  }
});

test('slugifies multiline Setext headings with inline Markdown', () => {
  const result = audit(
    [
      'An **emphasized** title',
      'with `code`',
      '=======================',
      '',
      '[Jump](#an-emphasized-title-with-code)',
    ].join('\n')
  );
  assert.equal(result.status, 0, result.stderr);
});
