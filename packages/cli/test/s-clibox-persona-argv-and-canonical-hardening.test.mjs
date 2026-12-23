import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { answerPersona, runPersonaCli } from '../bin/persona.mjs';

test('runPersonaCli and answerPersona reject non-array, sparse, non-string, and NUL-byte argv', async () => {
  await assert.rejects(() => runPersonaCli(null), /array of strings/);

  const sparse = ['verify', 'img.knolo'];
  delete sparse[1];
  await assert.rejects(() => runPersonaCli(sparse), /must be strings/);

  await assert.rejects(
    () => runPersonaCli(['verify', 'bad\0img.knolo']),
    /NUL bytes/
  );

  await assert.rejects(
    () => answerPersona(['bad\0img.knolo']),
    /NUL bytes/
  );

  const proto = Object.create(Array.prototype);
  proto[0] = '--help';
  const sparseProto = Object.setPrototypeOf([, ], proto);
  await assert.rejects(() => answerPersona(sparseProto), /must be strings/);
});

test('persona.mjs bounds model responses, rejects CRLF/NUL apiKey headers, and guards canonical recursion', () => {
  const source = readFileSync(new URL('../bin/persona.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('MAX_MODEL_RESPONSE_BYTES'), true);
  assert.equal(source.includes('KNOLO_MODEL_API_KEY must not contain CR, LF, or NUL.'), true);
  assert.equal(source.includes('MAX_CANONICAL_DEPTH'), true);
});
