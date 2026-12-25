import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
const checkSource = path.resolve(here, '../scripts/check-kar-bundle-graph.mjs');

function checkGraph(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-kar-graph-'));
  try {
    mkdirSync(path.join(root, 'scripts'));
    copyFileSync(checkSource, path.join(root, 'scripts/check-kar-bundle-graph.mjs'));
    const dist = path.join(root, 'packages/core/dist');
    mkdirSync(path.join(dist, 'kar/authoring'), { recursive: true });
    writeFileSync(path.join(dist, 'kar/index.js'), 'export {};\n');
    writeFileSync(path.join(dist, 'kar/authoring/index.js'), 'export {};\n');
    for (const [relativePath, content] of Object.entries(files)) {
      const full = path.resolve(dist, relativePath);
      assert.ok(full.startsWith(dist + path.sep));
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    return spawnSync(process.execPath, ['scripts/check-kar-bundle-graph.mjs'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 12000,
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('accepts a graph with only relative imports', () => {
  const result = checkGraph({
    'index.js': "import { value } from './helper.js';\nexport { value };\n",
    'helper.js': 'export const value = 1;\n',
  });
  assert.equal(result.status, 0, result.stderr);
});

test('rejects Node builtins in every import form', () => {
  const result = checkGraph({
    'index.js': [
      "import 'node:fs';",
      "import { readFile } from 'fs/promises';",
      "export const load = () => import('node:crypto');",
      "const os = require('node:os');",
      "import{join}from'node:path';",
      "import './evil.js';",
      '',
    ].join('\n'),
    'evil.js': "import { Worker } from 'worker_threads';\n",
  });
  assert.notEqual(result.status, 0);
  for (const specifier of [
    'node:fs',
    'fs/promises',
    'node:crypto',
    'node:os',
    'node:path',
    'worker_threads',
  ]) {
    assert.match(result.stderr, new RegExp(`-> ${specifier.replace('/', '\\/')}`));
  }
});
