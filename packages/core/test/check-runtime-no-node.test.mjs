import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { verifyRuntimeNoNode } from '../scripts/check-runtime-no-node.mjs';

function makeStubCore(dir, overrides = {}) {
  const files = {
    'src/index.ts': 'export const ok = true;\n',
    'dist/index.js': "export { helper } from './helper.js';\n",
    'dist/helper.js': 'export const helper = 1;\n',
    'dist/experimental/kar/index.js': 'export const kar = 1;\n',
    'dist/experimental/kar/authoring/index.js': 'export const auth = 1;\n',
    'dist/kar/index.js': 'export const pubKar = 1;\n',
    'dist/kar/authoring/index.js': 'export const pubAuth = 1;\n',
    'dist/composition/index.js': 'export const comp = 1;\n',
    'dist/cortex/index.js': 'export const cortex = 1;\n',
    'dist/kite/index.js': 'export const kite = 1;\n',
    ...overrides,
  };
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
}

test('verifyRuntimeNoNode catches transitive Node builtin imports in submodules', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-no-node-'));
  try {
    makeStubCore(dir);
    await verifyRuntimeNoNode(dir);

    // Transitive node:crypto import inside a submodule of dist/index.js
    makeStubCore(dir, {
      'dist/helper.js':
        "import { createHash } from 'node:crypto';\nexport const helper = createHash;\n",
    });
    await assert.rejects(
      () => verifyRuntimeNoNode(dir),
      /Node stdlib specifier/i
    );

    // Dynamic bare Node builtin import inside a transitive submodule of dist/kite/index.js
    makeStubCore(dir, {
      'dist/kite/index.js': "export { check } from './sub.js';\n",
      'dist/kite/sub.js':
        "export async function check() { return import('child_process'); }\n",
    });
    await assert.rejects(
      () => verifyRuntimeNoNode(dir),
      /Node stdlib specifier/i
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
