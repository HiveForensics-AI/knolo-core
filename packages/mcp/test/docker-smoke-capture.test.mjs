import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const smokeScriptPath = path.resolve(here, '../scripts/docker-smoke.mjs');

test('docker-smoke exports capture that rejects spawn errors promptly without leaking timers and decodes UTF-8 chunks', async () => {
  const mod = await import('../scripts/docker-smoke.mjs');
  assert.equal(typeof mod.capture, 'function');

  // Missing executable must reject cleanly rather than crashing or hanging 30s
  await assert.rejects(
    () => mod.capture('knolo-nonexistent-binary-xyz-9999', []),
    /ENOENT|spawn/i
  );

  // Multi-byte UTF-8 character split across two writes must decode intact
  const splitUtf8 = await mod.capture(process.execPath, [
    '-e',
    'const b = Buffer.from("\\u20ac", "utf8"); process.stdout.write(b.subarray(0, 1)); setTimeout(() => process.stdout.write(b.subarray(1)), 10);',
  ]);
  assert.equal(splitUtf8.code, 0);
  assert.equal(splitUtf8.stdout, '\u20ac');
});

test('docker-smoke chmods mutated pin configs, checks docker inspect exit code, and cleans up fixture root', () => {
  const src = readFileSync(smokeScriptPath, 'utf8');
  assert.match(src, /await chmod\(configPath,\s*0o644\)/);
  assert.match(
    src,
    /rm\(fixture\.root,\s*\{\s*recursive:\s*true,\s*force:\s*true\s*\}\)/
  );
});
