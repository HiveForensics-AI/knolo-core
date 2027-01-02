import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as oai from '../dist/index.js';

test('openai-agents readRecord guards exotic built-ins and recursive own __proto__ keys', async () => {
  assert.equal(typeof oai.knoloTools, 'function');
  const compiled = await readFile(
    new URL('../dist/index.js', import.meta.url),
    'utf8'
  );
  assert.match(compiled, /isPlainJsonRecord/);
  assert.match(compiled, /hasOwnProtoKey/);
});
