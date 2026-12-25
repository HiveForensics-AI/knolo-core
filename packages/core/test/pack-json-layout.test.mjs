import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mountPack, query } from '../dist/index.js';

const packs = new URL('../../../conformance/packs/', import.meta.url);

test('the packs with rewritten JSON migrate to the checked-in images', () => {
  const script = fileURLToPath(new URL('emit-rewritten-json.mjs', packs));
  const output = execFileSync(process.execPath, [script, '--check'], {
    encoding: 'utf8',
  });
  assert.equal(output, 'Checked 4 packs.\n');
});

test('a registry before the version does not change which block a query returns', async () => {
  const text = readFileSync(
    new URL('legacy-v3-agents-first.fixture.base64', packs),
    'utf8'
  );
  const pack = await mountPack({
    src: new Uint8Array(Buffer.from(text, 'base64')),
  });
  assert.equal(pack.meta.version, 3);
  assert.equal(query(pack, 'alpha')[0].source, 'a');
  assert.equal(query(pack, 'gamma')[0].source, 'b');
});
