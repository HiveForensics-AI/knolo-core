import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { copyCompositionSchemas } from '../scripts/copy-composition-schemas.mjs';

test('copyCompositionSchemas prunes stale schemas, skips directories, and fails on empty source', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-copy-composition-'));
  try {
    const source = path.join(dir, 'src');
    const target = path.join(dir, 'dst');
    mkdirSync(source, { recursive: true });
    mkdirSync(target, { recursive: true });

    // Empty source must fail closed
    assert.throws(
      () => copyCompositionSchemas({ source, target }),
      /No .*schemas found/i
    );

    // Populate one real schema, one directory ending in .schema.json, and one stale target schema
    writeFileSync(
      path.join(source, 'current.schema.json'),
      '{"ok":true}\n',
      'utf8'
    );
    mkdirSync(path.join(source, 'nested.schema.json'));
    writeFileSync(
      path.join(target, 'stale.schema.json'),
      '{"stale":true}\n',
      'utf8'
    );

    const copied = copyCompositionSchemas({ source, target });
    assert.deepEqual(copied, ['current.schema.json']);
    assert.equal(existsSync(path.join(target, 'stale.schema.json')), false);
    assert.equal(existsSync(path.join(target, 'nested.schema.json')), false);
    assert.equal(
      readFileSync(path.join(target, 'current.schema.json'), 'utf8'),
      '{"ok":true}\n'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
