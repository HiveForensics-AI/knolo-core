import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadCoreModule } from '../bin/load-core.mjs';

test('loadCoreModule preserves data:/node: errors and uses monotonic epochs across calls', async () => {
  // data: and node: specifiers must not have ?knolo-epoch= appended on retries.
  await assert.rejects(
    () =>
      loadCoreModule(
        ['data:text/javascript,export const a = 1;'],
        (mod) => Boolean(mod.missing)
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof SyntaxError) &&
      /did not export the expected API/.test(err.message)
  );

  await assert.rejects(
    () => loadCoreModule(['node:path'], (mod) => Boolean(mod.missing)),
    (err) =>
      err instanceof Error &&
      err.code !== 'ERR_UNKNOWN_BUILTIN_MODULE' &&
      /did not export the expected API/.test(err.message)
  );

  // If a file fails during an earlier call and is then repaired, a subsequent call must pick up the new module.
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-load-core-'));
  const target = path.join(dir, 'mod.mjs');
  try {
    writeFileSync(target, 'export const ready = false;\n');
    await assert.rejects(
      () => loadCoreModule([target], (mod) => mod.ready === true),
      /did not export the expected API/
    );

    writeFileSync(target, 'export const ready = true;\n');
    const loaded = await loadCoreModule([target], (mod) => mod.ready === true);
    assert.equal(loaded.ready, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
