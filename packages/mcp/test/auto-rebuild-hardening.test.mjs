import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_REBUILD_TIMEOUT_MS,
  runConfiguredRebuild,
} from '../dist/auto-rebuild.js';

test('runConfiguredRebuild rejects invalid spec, command, args, cwd, and timeoutMs values', async () => {
  for (const badSpec of [null, 'cmd', []]) {
    await assert.rejects(
      () => runConfiguredRebuild(badSpec),
      /must be an object/i
    );
  }
  const revokedSpec = Proxy.revocable({ command: process.execPath }, {});
  revokedSpec.revoke();
  await assert.rejects(
    () => runConfiguredRebuild(revokedSpec.proxy),
    /must be an object/i
  );

  const revokedArgs = Proxy.revocable(['-v'], {});
  revokedArgs.revoke();
  await assert.rejects(
    () =>
      runConfiguredRebuild({
        command: process.execPath,
        args: revokedArgs.proxy,
      }),
    /Rebuild args must be an array of strings/i
  );
  const inherited = Object.create({
    command: process.execPath,
    args: ['-e', 'process.exit(0)'],
    timeoutMs: 1000,
  });
  await assert.rejects(() => runConfiguredRebuild(inherited), /command/i);

  for (const badCmd of ['', '   ', 'node\0bad', 123]) {
    await assert.rejects(
      () => runConfiguredRebuild({ command: badCmd }),
      /command/i
    );
  }
  const sparseArgs = new Array(1);
  for (const badArgs of ['not-array', sparseArgs, ['ok', 'bad\0arg'], [42]]) {
    await assert.rejects(
      () => runConfiguredRebuild({ command: process.execPath, args: badArgs }),
      /args/i
    );
  }
  for (const badCwd of ['', '   ', 'dir\0bad', 99]) {
    await assert.rejects(
      () => runConfiguredRebuild({ command: process.execPath, cwd: badCwd }),
      /cwd/i
    );
  }
  for (const badTimeout of [
    0,
    -1,
    -0,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '500',
  ]) {
    await assert.rejects(
      () =>
        runConfiguredRebuild({
          command: process.execPath,
          timeoutMs: badTimeout,
        }),
      /timeoutMs/i
    );
  }
});

test('runConfiguredRebuild clamps overflowing timeoutMs to MAX_REBUILD_TIMEOUT_MS instead of firing in 1ms', async (t) => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-mcp-timeout-clamp-')
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const marker = path.join(root, 'done.txt');
  const script = path.join(root, 'work.mjs');
  await writeFile(
    script,
    `import { writeFileSync } from 'node:fs';\nsetTimeout(() => writeFileSync(${JSON.stringify(marker)}, 'ok'), 120);\n`
  );
  await runConfiguredRebuild({
    command: process.execPath,
    args: [script],
    timeoutMs: Math.max(MAX_REBUILD_TIMEOUT_MS + 1, 2_500_000_000),
  });
  assert.equal(await readFile(marker, 'utf8'), 'ok');
});
