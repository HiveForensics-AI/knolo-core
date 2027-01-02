import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/check-v5-release.mjs');

test('check-v5-release passes on built repo and exports findRuntimeNodeImports', async () => {
  const out = execFileSync(process.execPath, [scriptPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.match(out, /V5 release preflight passed/);

  const mod = await import('../scripts/check-v5-release.mjs');
  assert.equal(mod.releasePreflightPassed, true);
  assert.equal(typeof mod.findRuntimeNodeImports, 'function');

  // Verify transitive Node builtin leak (dynamic, side-effect, bare builtin) is detected
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-v5-rel-'));
  try {
    writeFileSync(
      path.join(dir, 'index.js'),
      "export { helper } from './helper.js';\n",
      'utf8'
    );
    writeFileSync(
      path.join(dir, 'helper.js'),
      "import './nested.js';\nexport const helper = () => import('node:child_process');\n",
      'utf8'
    );
    writeFileSync(
      path.join(dir, 'nested.js'),
      "import { pipeline } from 'stream/promises';\nexport { pipeline };\n",
      'utf8'
    );
    const hits = mod.findRuntimeNodeImports(path.join(dir, 'index.js'));
    assert.ok(hits.some((h) => h.includes('node:child_process')));
    assert.ok(hits.some((h) => h.includes('stream/promises')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
