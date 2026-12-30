import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/check-kar-bundle-graph.mjs');

function makeFixtureDist(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-bundle-'));
  mkdirSync(path.join(dir, 'kar/authoring'), { recursive: true });
  writeFileSync(path.join(dir, 'index.js'), 'export const root = 1;\n', 'utf8');
  writeFileSync(
    path.join(dir, 'kar/index.js'),
    'export const kar = 1;\n',
    'utf8'
  );
  writeFileSync(
    path.join(dir, 'kar/authoring/index.js'),
    'export const auth = 1;\n',
    'utf8'
  );
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return dir;
}

test('check-kar-bundle-graph rejects unknown CLI arguments and passes on real dist', () => {
  const out = execFileSync(process.execPath, [scriptPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.match(out, /no Node builtin imports/i);

  assert.throws(
    () =>
      execFileSync(process.execPath, [scriptPath, '--unknown'], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    /Usage: node scripts\/check-kar-bundle-graph\.mjs/
  );
});

test('checkKarBundleGraph detects bare builtins, side-effect imports, dynamic imports, and transitive relative imports', async () => {
  const { checkKarBundleGraph } =
    await import('../scripts/check-kar-bundle-graph.mjs');

  // 1. Bare Node builtin beyond fs/path/crypto/os/child_process (e.g. url, stream/web)
  const bareDir = makeFixtureDist({
    'kar/index.js': "import { URL } from 'url';\nexport { URL };\n",
  });
  try {
    const hits = checkKarBundleGraph(bareDir);
    assert.ok(hits.some((h) => h.includes('url')));
  } finally {
    rmSync(bareDir, { recursive: true, force: true });
  }

  // 2. Side-effect Node builtin import
  const sideEffectDir = makeFixtureDist({
    'kar/index.js': "import 'node:fs';\nexport const ok = true;\n",
  });
  try {
    const hits = checkKarBundleGraph(sideEffectDir);
    assert.ok(hits.some((h) => h.includes('node:fs')));
  } finally {
    rmSync(sideEffectDir, { recursive: true, force: true });
  }

  // 3. Dynamic import of Node builtin via transitive side-effect relative import
  const dynamicDir = makeFixtureDist({
    'kar/index.js': "import './side.js';\nexport const ok = true;\n",
    'kar/side.js':
      "export async function f() { return import('worker_threads'); }\n",
  });
  try {
    const hits = checkKarBundleGraph(dynamicDir);
    assert.ok(hits.some((h) => h.includes('worker_threads')));
  } finally {
    rmSync(dynamicDir, { recursive: true, force: true });
  }

  // 4. Dynamic relative import leading to require('zlib')
  const dynRelDir = makeFixtureDist({
    'kar/authoring/index.js':
      "export const load = () => import('./lazy.js');\n",
    'kar/authoring/lazy.js': "const z = require('zlib');\nexport default z;\n",
  });
  try {
    const hits = checkKarBundleGraph(dynRelDir);
    assert.ok(hits.some((h) => h.includes('zlib')));
  } finally {
    rmSync(dynRelDir, { recursive: true, force: true });
  }
});
