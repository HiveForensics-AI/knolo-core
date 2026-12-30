import { verifyBox as verifyBoxFold } from '../dist/build.js';
import { defaultBoxConfig as defaultBoxConfigFold } from '../dist/config.js';
import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  BoxError,
  buildBox,
  ensureFresh,
  rebuildChanged,
} from '../dist/index.js';

function makeBoxConfig(root, output, docsDir) {
  return {
    version: 1,
    agentId: 'box-test',
    agents: ['box-test'],
    grokHome: root,
    output,
    autoRebuild: true,
    scopes: {
      files: { roots: [docsDir] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
}

test('writeAutoRebuild refuses an existing auto-rebuild.json symlink without overwriting target', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-symlink-'));
  try {
    const docsDir = path.join(root, 'skills');
    const output = path.join(root, 'out');
    await mkdir(docsDir, { recursive: true });
    await writeFile(path.join(docsDir, 'guide.md'), 'Initial skill guide.\n');

    const config = makeBoxConfig(root, output, docsDir);
    await buildBox(config, new Date('2026-06-01T00:00:00Z'));

    // Modify source so rebuildChanged triggers writeAutoRebuild.
    await writeFile(path.join(docsDir, 'guide.md'), 'Updated skill guide.\n');

    const victim = path.join(root, 'victim.txt');
    await writeFile(victim, 'DO NOT OVERWRITE\n');
    await symlink(victim, path.join(output, 'auto-rebuild.json'));

    await assert.rejects(
      () => rebuildChanged(config, new Date('2026-06-01T00:01:00Z')),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_CONFIG' &&
        /symbolic link/i.test(error.message)
    );

    assert.equal(
      await readFile(victim, 'utf8'),
      'DO NOT OVERWRITE\n',
      'symlink target must remain untouched'
    );

    const entries = await readdir(output);
    assert.equal(
      entries.some((name) => name.startsWith('.auto-rebuild.')),
      false,
      'no leftover temporary files should remain'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('writeAutoRebuild refuses a non-regular auto-rebuild.json path and symlinked output dir', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-nonfile-'));
  try {
    const docsDir = path.join(root, 'skills');
    const output = path.join(root, 'out');
    await mkdir(docsDir, { recursive: true });
    await writeFile(path.join(docsDir, 'guide.md'), 'Initial skill guide.\n');

    const config = makeBoxConfig(root, output, docsDir);
    await buildBox(config, new Date('2026-06-01T00:00:00Z'));

    await writeFile(path.join(docsDir, 'guide.md'), 'Changed skill guide.\n');
    await mkdir(path.join(output, 'auto-rebuild.json'));

    await assert.rejects(
      () => ensureFresh(config, new Date('2026-06-01T00:01:00Z')),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_CONFIG' &&
        /regular file/i.test(error.message)
    );

    const realDir = path.join(root, 'real-out');
    await mkdir(realDir, { recursive: true });
    const linkDir = path.join(root, 'link-out');
    await symlink(realDir, linkDir, 'junction');
    const linkConfig = makeBoxConfig(root, linkDir, docsDir);
    await assert.rejects(
      () => rebuildChanged(linkConfig, new Date('2026-06-01T00:02:00Z')),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_CONFIG' &&
        /symbolic link/i.test(error.message)
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('writeAutoRebuild atomically writes auto-rebuild.json and leaves no temp files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-atomic-'));
  try {
    const docsDir = path.join(root, 'skills');
    const output = path.join(root, 'out');
    await mkdir(docsDir, { recursive: true });
    await writeFile(path.join(docsDir, 'guide.md'), 'Version one.\n');

    const config = makeBoxConfig(root, output, docsDir);
    await buildBox(config, new Date('2026-06-01T00:00:00Z'));

    await writeFile(path.join(docsDir, 'guide.md'), 'Version two.\n');
    const first = await rebuildChanged(
      config,
      new Date('2026-06-01T00:01:00Z')
    );
    assert.ok(first && first.ok === true);

    const stored = JSON.parse(
      await readFile(path.join(output, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(stored.version, 1);
    assert.equal(stored.ok, true);
    assert.equal(stored.at, '2026-06-01T00:01:00.000Z');

    await writeFile(path.join(docsDir, 'guide.md'), 'Version three.\n');
    const second = await rebuildChanged(
      config,
      new Date('2026-06-01T00:02:00Z')
    );
    assert.ok(second && second.ok === true);

    const storedSecond = JSON.parse(
      await readFile(path.join(output, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(storedSecond.at, '2026-06-01T00:02:00.000Z');

    const entries = await readdir(output);
    assert.equal(
      entries.some((name) => name.startsWith('.auto-rebuild.')),
      false,
      'atomic rename must leave zero temporary files'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyBox ignores malformed or inherited scopes entries in pins.json and rebuildChanged preserves UTF-16 surrogate pairs in failure reasons', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-build-pins-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const output = path.join(dir, 'out');
  const files = path.join(dir, 'files');
  await mkdir(output, { recursive: true });
  await mkdir(files, { recursive: true });
  const config = defaultBoxConfigFold({}, dir);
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
  const report = await verifyBoxFold(config);
  assert.equal(report.ok, false);
  assert.deepEqual(report.scopes, []);
  assert.match(report.reason ?? '', /No pinned images/);

  // Empty pin object (missing own sha256/stateRoot/builtAt/sourceDigest) must be ignored.
  await writeFile(
    path.join(output, 'pins.json'),
    JSON.stringify({ version: 1, scopes: { files: {} }, skipped: [] })
  );
  const emptyPinReport = await verifyBoxFold(config);
  assert.equal(emptyPinReport.ok, false);
  assert.deepEqual(emptyPinReport.scopes, []);

  await writeFile(
    path.join(output, 'pins.json'),
    JSON.stringify({ version: 1, scopes: [], skipped: [] })
  );
  const reportArr = await verifyBoxFold(config);
  assert.equal(reportArr.ok, false);
  assert.deepEqual(reportArr.scopes, []);

  await writeFile(path.join(files, 'guide.md'), '# Guide\n\nHello world.\n');
  await buildBox(config);
  const okReport = await verifyBoxFold(config);
  assert.equal(okReport.ok, true);

  // Trigger a rebuild failure whose error message crosses index 176..177 inside a UTF-16 surrogate pair.
  // Split across two directory components so each segment stays well below POSIX NAME_MAX (255 bytes).
  for (const pad of ['', 'x', 'xx', 'xxx']) {
    const longOut = path.join(
      dir,
      'a_' + pad + '\u{1F680}'.repeat(35),
      'b_' + '\u{1F680}'.repeat(35)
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
