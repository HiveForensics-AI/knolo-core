import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('legacy packs with a claim graph migrate to the checked-in images', () => {
  const script = fileURLToPath(
    new URL(
      '../../../conformance/packs/emit-legacy-claims.mjs',
      import.meta.url
    )
  );
  const output = execFileSync(process.execPath, [script, '--check'], {
    encoding: 'utf8',
  });
  assert.equal(output, 'Checked 4 packs.\n');
});
