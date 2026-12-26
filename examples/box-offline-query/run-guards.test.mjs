import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'run.mjs'), 'utf8');

test('box-offline-query run.mjs guards JSON.parse on stdout lines and signal exits', () => {
  assert.match(SRC, /try \{\s*messages\.push\(JSON\.parse\(line\)\);\s*\} catch/);
  assert.match(SRC, /result\.code === null && result\.signal/);
});
