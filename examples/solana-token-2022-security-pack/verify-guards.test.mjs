import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'verify.mjs'), 'utf8');

test('solana-token-2022 verify.mjs guards spawnSync errors and validates sha256 pin format', () => {
  assert.match(SRC, /if \(result\.error\)/);
  assert.match(SRC, /64-char hex digest/);
});
