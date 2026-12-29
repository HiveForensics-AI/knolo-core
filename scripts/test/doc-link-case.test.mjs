import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

function audit(t, links) {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-doc-case-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = path.join(root, 'scripts', 'check-doc-links.mjs');
  mkdirSync(path.dirname(script));
  copyFileSync(new URL('../check-doc-links.mjs', import.meta.url), script);
  mkdirSync(path.join(root, 'Guides'));
  writeFileSync(path.join(root, 'Guides', 'Quick Start.md'), '# Setup\n');
  writeFileSync(path.join(root, 'Guides', 'Example.json'), '{}');
  writeFileSync(path.join(root, 'index.md'), links);
  return spawnSync(process.execPath, [script], { encoding: 'utf8' });
}

test('reports directory and file spelling even on case-insensitive volumes', (t) => {
  const result = audit(
    t,
    '[guide](guides/Quick%20Start.md#setup)\n[data](Guides/example.json)'
  );
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /index\.md: .*guides\/Quick%20Start\.md#setup.*Guides/
  );
  assert.match(
    result.stderr,
    /index\.md: .*Guides\/example\.json.*Example\.json/
  );
});

test('accepts exact names after decoding and path normalization', (t) => {
  const result = audit(
    t,
    '[guide](./Guides/Quick%20Start.md#setup)\n[data](Guides/../Guides/Example.json)'
  );
  assert.equal(result.status, 0, result.stderr);
});

test('a genuinely absent file still reports a missing target', (t) => {
  const result = audit(t, '[missing](Guides/absent.md)');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /index\.md: missing target Guides\/absent\.md/);
});
