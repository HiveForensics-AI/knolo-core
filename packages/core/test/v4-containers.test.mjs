import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('the shared V4 containers hold what mountPack accepts and refuses', () => {
  const script = fileURLToPath(
    new URL(
      '../../../conformance/packs/emit-v4-containers.mjs',
      import.meta.url
    )
  );
  const output = execFileSync(process.execPath, [script, '--check'], {
    encoding: 'utf8',
  });
  assert.equal(output, 'Checked 67 containers.\n');
});
