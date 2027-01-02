import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { mountKnowledgeImageV5 } from '../dist/index.js';

const directory = new URL('../../../conformance/vqf1/', import.meta.url);
const vectors = JSON.parse(
  readFileSync(new URL('noncanonical-bodies.json', directory), 'utf8')
);
const mount = (image) =>
  mountKnowledgeImageV5(Uint8Array.from(Buffer.from(image, 'base64')));

test('the canonical form of the shared noncanonical VQF bodies mounts', () => {
  assert.equal(mount(vectors.canonical).stateRoot, vectors.stateRoot);
});

for (const { name, image } of vectors.noncanonical) {
  test(`rejects a noncanonical VQF ${name}`, () => {
    assert.throws(() => mount(image), /Non-canonical VQF/);
  });
}

test('the checked-in noncanonical VQF bodies match their generator', () => {
  execFileSync(process.execPath, [
    fileURLToPath(new URL('emit-noncanonical-bodies.mjs', directory)),
    '--check',
  ]);
});
