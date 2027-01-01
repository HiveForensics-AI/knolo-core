import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditDocLinks } from '../scripts/check-doc-links.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/check-doc-links.mjs');

test('blocks repo-root escape links even when the external file exists', (t) => {
  const parent = mkdtempSync(path.join(tmpdir(), 'knolo-doc-links-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));

  const outsideFile = path.join(parent, 'outside-repo.txt');
  writeFileSync(outsideFile, 'secret outside repo\n', 'utf8');

  const fakeRepo = path.join(parent, 'repo');
  mkdirSync(path.join(fakeRepo, 'docs'), { recursive: true });
  writeFileSync(
    path.join(fakeRepo, 'docs/escape.md'),
    '# Escape\n\nSee [escape](../../outside-repo.txt).\n',
    'utf8'
  );

  const result = auditDocLinks(fakeRepo);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /escapes repository root/);
});

test('strips URL query strings before resolving relative targets and validates anchors', (t) => {
  const fakeRepo = mkdtempSync(path.join(tmpdir(), 'knolo-doc-query-'));
  t.after(() => rmSync(fakeRepo, { recursive: true, force: true }));

  mkdirSync(path.join(fakeRepo, 'docs'), { recursive: true });
  writeFileSync(
    path.join(fakeRepo, 'docs/target.md'),
    '# Target\n\n## Real Heading\n\nBody.\n',
    'utf8'
  );
  writeFileSync(
    path.join(fakeRepo, 'docs/good-query.md'),
    '# Good\n\nSee [valid](./target.md?plain=1#real-heading).\n',
    'utf8'
  );

  const ok = auditDocLinks(fakeRepo);
  assert.deepEqual(ok.failures, []);

  writeFileSync(
    path.join(fakeRepo, 'docs/bad-query.md'),
    '# Bad\n\nSee [broken](./target.md?plain=1#missing-heading).\n',
    'utf8'
  );
  const bad = auditDocLinks(fakeRepo);
  assert.equal(bad.failures.length, 1);
  assert.match(bad.failures[0], /missing anchor/);
});

test('validates anchors on directory links against directory README.md', (t) => {
  const fakeRepo = mkdtempSync(path.join(tmpdir(), 'knolo-doc-dir-'));
  t.after(() => rmSync(fakeRepo, { recursive: true, force: true }));

  mkdirSync(path.join(fakeRepo, 'docs/sub'), { recursive: true });
  mkdirSync(path.join(fakeRepo, 'docs/empty-sub'), { recursive: true });
  writeFileSync(
    path.join(fakeRepo, 'docs/sub/README.md'),
    '# Sub\n\n## Existing Section\n\nDetails.\n',
    'utf8'
  );
  writeFileSync(
    path.join(fakeRepo, 'docs/index.md'),
    '# Index\n\n- [ok](./sub#existing-section)\n',
    'utf8'
  );
  assert.deepEqual(auditDocLinks(fakeRepo).failures, []);

  writeFileSync(
    path.join(fakeRepo, 'docs/broken.md'),
    '# Broken\n\n- [bad-anchor](./sub#nonexistent-anchor)\n- [no-readme](./empty-sub#any)\n',
    'utf8'
  );
  const res = auditDocLinks(fakeRepo);
  assert.equal(res.failures.length, 2);
  assert.ok(res.failures.some((line) => line.includes('missing anchor')));
  assert.ok(
    res.failures.some((line) => line.includes('missing directory README'))
  );
});

test('real repository documentation passes node scripts/check-doc-links.mjs', () => {
  const res = spawnSync(process.execPath, [scriptPath], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /Documentation link audit passed/);
});
