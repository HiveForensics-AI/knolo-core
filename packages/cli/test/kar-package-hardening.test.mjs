import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runKarAuthoring } from '../bin/kar-graph.mjs';

test('kar package rejects invalid UTF-8 graph bytes, honors --json on verify, and rejects extra positional args', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-kar-pkg-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const imagePath = path.join(dir, 'knowledge.knolo');
  const badGraphPath = path.join(dir, 'knowledge.kar.json');
  const manifestPath = path.join(dir, 'kar-manifest.json');
  writeFileSync(imagePath, Buffer.from([1, 2, 3, 4]));
  // Valid JSON structure with an invalid UTF-8 byte sequence inside a string value.
  writeFileSync(
    badGraphPath,
    Buffer.concat([Buffer.from('{"bad":"'), Buffer.from([0xff, 0xfe]), Buffer.from('"}')])
  );
  writeFileSync(manifestPath, JSON.stringify({ format: 'kar-manifest-1' }));

  // 1. packageCommand must fail closed on invalid UTF-8 bytes in --graph instead of substituting U+FFFD.
  await assert.rejects(
    () =>
      runKarAuthoring('package', [], {
        image: imagePath,
        graph: badGraphPath,
        out: path.join(dir, 'out-pkg'),
      }),
    /KAR_INPUT_NOT_UTF8/
  );

  // 2. verifyPackage must fail closed on invalid UTF-8 bytes in knowledge.kar.json.
  await assert.rejects(
    () => runKarAuthoring('package', ['verify', dir], {}),
    /KAR_INPUT_NOT_UTF8/
  );

  // 3. verifyPackage must reject extra positional arguments.
  await assert.rejects(
    () => runKarAuthoring('package', ['verify', dir, 'extra-arg'], {}),
    /Unexpected kar package verify argument/
  );

  // 4. verifyPackage with valid UTF-8 JSON but invalid bundle honors --json output.
  writeFileSync(badGraphPath, '{}');
  const logs = [];
  const origLog = console.log;
  const origExit = process.exitCode;
  console.log = (...args) => logs.push(args.join(' '));
  try {
    await runKarAuthoring('package', ['verify', dir], { json: true });
  } finally {
    console.log = origLog;
    process.exitCode = origExit;
  }
  const parsed = JSON.parse(logs.join('\n'));
  assert.equal(parsed.ok, false);
  assert.ok(Array.isArray(parsed.diagnostics));
});
