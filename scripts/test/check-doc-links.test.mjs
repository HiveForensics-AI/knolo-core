import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

function fixture(t, links) {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'knolo-links-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = path.join(root, 'scripts', 'check-doc-links.mjs');
  fs.mkdirSync(path.dirname(script));
  fs.copyFileSync(new URL('../check-doc-links.mjs', import.meta.url), script);
  fs.writeFileSync(path.join(root, 'guide.md'), '# Setup\n# Run\n');
  fs.writeFileSync(path.join(root, 'other.md'), '# Setup\n');
  fs.writeFileSync(path.join(root, 'index.md'), links);
  return { root, audit: () => import(pathToFileURL(script).href) };
}

test('repeated fragments share a target read within one audit', async (t) => {
  const { root, audit } = fixture(
    t,
    '# Start\n[here](#start)\n' +
      '[setup](guide.md#setup)\n[run](./guide.md#run)\n'.repeat(20)
  );
  const reader = t.mock.method(fs, 'readFileSync');
  syncBuiltinESMExports();
  try {
    await audit();
    const reads = reader.mock.calls.filter(
      (call) => call.arguments[0] === path.join(root, 'guide.md')
    );
    // One read as a source, at most one more as a fragment target.
    assert.ok(reads.length <= 2, `guide.md read ${reads.length} times`);
  } finally {
    reader.mock.restore();
    syncBuiltinESMExports();
  }
});

test('a later fragment still has to exist in the correct file', async (t) => {
  const { audit } = fixture(
    t,
    '[ok](guide.md#run)\n[ok](other.md#setup)\n[bad](other.md#run)'
  );
  await assert.rejects(audit(), /index\.md: missing anchor other\.md#run/);
});
