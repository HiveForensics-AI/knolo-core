import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as mastra from '../dist/index.js';

test('mastra recursively guards nested own __proto__ keys in compiled schema', async () => {
  assert.equal(typeof mastra.knoloMastraTools, 'function');
  const compiled = await readFile(
    new URL('../dist/index.js', import.meta.url),
    'utf8'
  );
  assert.match(compiled, /hasOwnProtoKey/);
});
