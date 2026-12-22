import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'chat.mjs'), 'utf8');

test('persona-chat chat.mjs uses safe error formatting and process.exitCode', () => {
  assert.match(SRC, /function formatError/);
  assert.match(SRC, /Number\.isInteger\(result\?\.exitCode\)/);
  assert.match(SRC, /process\.exitCode = 1/);
});
