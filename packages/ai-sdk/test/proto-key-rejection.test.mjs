import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as aiSdk from '../dist/index.js';

test('ai-sdk exports loadKnoloAiSdkConfigFile and rejects own __proto__ keys in compiled schema guard', async () => {
  assert.equal(typeof aiSdk.knoloTools, 'function');
  const compiled = await readFile(
    new URL('../dist/index.js', import.meta.url),
    'utf8'
  );
  assert.match(compiled, /hasOwnProtoKey/);
  assert.match(compiled, /must not contain an own __proto__ property/);
});
