import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildBox, rebuildChanged, verifyBox } from '../dist/build.js';
import { defaultBoxConfig } from '../dist/config.js';

test('verifyBox ignores malformed or inherited scopes entries in pins.json and rebuildChanged preserves UTF-16 surrogate pairs in failure reasons', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-build-pins-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const output = path.join(dir, 'out');
  const files = path.join(dir, 'files');
  await mkdir(output, { recursive: true });
  await mkdir(files, { recursive: true });
  const config = defaultBoxConfig({}, dir);
  config.output = output;
  config.scopes.files.roots = [files];
  config.scopes.skills.roots = [];
  config.scopes.memory.roots = [];
  config.scopes.transcripts.roots = [];

  await writeFile(
    path.join(output, 'pins.json'),
    JSON.stringify({
      version: 1,
      scopes: { files: 'corrupted-pin', skills: { sha256: 123 } },
      skipped: [],
    })
  );
  const report = await verifyBox(config);
  assert.equal(report.ok, false);
  assert.deepEqual(report.scopes, []);
  assert.match(report.reason ?? '', /No pinned images/);

  // Empty pin object with inherited Object.prototype pin fields must still be ignored.
  await writeFile(
    path.join(output, 'pins.json'),
    JSON.stringify({ version: 1, scopes: { files: {} }, skipped: [] })
  );
  for (const key of ['sha256', 'stateRoot', 'builtAt', 'sourceDigest']) {
    Object.defineProperty(Object.prototype, key, {
      value: 'inherited',
      configurable: true,
    });
  }
  try {
    const inheritedReport = await verifyBox(config);
    assert.equal(inheritedReport.ok, false);
    assert.deepEqual(inheritedReport.scopes, []);
  } finally {
    for (const key of ['sha256', 'stateRoot', 'builtAt', 'sourceDigest']) {
      delete Object.prototype[key];
    }
  }

  await writeFile(
    path.join(output, 'pins.json'),
    JSON.stringify({ version: 1, scopes: [], skipped: [] })
  );
  const reportArr = await verifyBox(config);
  assert.equal(reportArr.ok, false);
  assert.deepEqual(reportArr.scopes, []);

  await writeFile(path.join(files, 'guide.md'), '# Guide\n\nHello world.\n');
  await buildBox(config);
  const okReport = await verifyBox(config);
  assert.equal(okReport.ok, true);

  // Trigger a rebuild failure whose error message crosses index 176..177 inside a UTF-16 surrogate pair.
  // Split across two directory components so each segment stays well below POSIX NAME_MAX (255 bytes).
  for (const pad of ['', 'x', 'xx', 'xxx']) {
    const longOut = path.join(
      dir,
      'a_' + pad + '🚀'.repeat(35),
      'b_' + '🚀'.repeat(35)
    );
    const emojiConfig = { ...config, output: longOut };
    await mkdir(path.join(longOut, 'policy.json.next'), { recursive: true });
    const rebuilt = await rebuildChanged(emojiConfig);
    assert.ok(
      rebuilt && rebuilt.ok === false && typeof rebuilt.reason === 'string'
    );
    assert.equal(
      rebuilt.reason.isWellFormed(),
      true,
      `Expected well-formed UTF-16 reason, got: ${JSON.stringify(rebuilt.reason)}`
    );
    const stored = JSON.parse(
      await readFile(path.join(longOut, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(stored.reason.isWellFormed(), true);
  }
});
