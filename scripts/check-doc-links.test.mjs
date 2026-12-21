import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function audit(t, headings, anchor, crossFile = false) {
  const root = mkdtempSync(join(tmpdir(), 'knolo-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'));
  const script = join(root, 'scripts', 'check-doc-links.mjs');
  copyFileSync(new URL('./check-doc-links.mjs', import.meta.url), script);
  const link = `[Jump](${crossFile ? 'page.md' : ''}#${anchor})\n`;
  const page = headings.map((title) => `## ${title}\n`).join('\n');
  writeFileSync(join(root, 'page.md'), crossFile ? page : page + link);
  if (crossFile) writeFileSync(join(root, 'index.md'), link);
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

test('a literal suffix reserves its anchor before a duplicate heading', (t) => {
  const result = audit(t, ['API', 'API-1', 'API', 'API'], 'api-3');
  assert.equal(result.status, 0, result.stderr);
});

test('a literal heading can collide with an earlier generated anchor', (t) => {
  const result = audit(t, ['API', 'API', 'API-1'], 'api-1-1', true);
  assert.equal(result.status, 0, result.stderr);
});

test('an unused suffix is still reported as missing', (t) => {
  const result = audit(t, ['API', 'API-1', 'API'], 'api-3');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing anchor #api-3/);
});
