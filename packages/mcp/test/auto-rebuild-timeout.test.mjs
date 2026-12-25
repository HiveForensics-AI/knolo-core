import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runConfiguredRebuild } from '../dist/auto-rebuild.js';

function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitFor(check, ms) {
  const deadline = Date.now() + ms;
  while (!(await check()) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function sizeOf(file) {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

// The hook keeps writing its output until it is killed, the way a hung
// rebuild keeps writing the image. Once the timed-out run has resolved, the
// caller refreshes and the next rebuild may start, so the hook must be gone.
test('a timed-out rebuild resolves only after the killed hook has exited', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-rebuild-'));
  let pid;
  t.after(async () => {
    if (pid !== undefined && processAlive(pid)) process.kill(pid, 'SIGKILL');
    await waitFor(() => pid === undefined || !processAlive(pid), 5000);
    await rm(root, { recursive: true, force: true });
  });
  const pidFile = path.join(root, 'hook.pid');
  const output = path.join(root, 'image.out');
  const script = path.join(root, 'hang.mjs');
  await writeFile(
    script,
    `import { appendFileSync, writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nsetInterval(() => appendFileSync(${JSON.stringify(output)}, 'x'), 2);\n`
  );

  await runConfiguredRebuild({
    command: process.execPath,
    args: [script],
    timeoutMs: 2000,
  });

  pid = Number(await readFile(pidFile, 'utf8'));
  assert.equal(
    processAlive(pid),
    false,
    'the timed-out hook was still running after the rebuild resolved'
  );
  const settled = await sizeOf(output);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(
    await sizeOf(output),
    settled,
    'the timed-out hook kept writing after the rebuild resolved'
  );
});

test('a hook that exits before its timeout still resolves promptly', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-rebuild-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = path.join(root, 'quick.mjs');
  await writeFile(script, 'process.exit(0);\n');
  const started = Date.now();
  await runConfiguredRebuild({
    command: process.execPath,
    args: [script],
    timeoutMs: 30_000,
  });
  assert.ok(
    Date.now() - started < 10_000,
    'the rebuild waited for its timeout'
  );
});

test('a hook that cannot start resolves without rejecting', async () => {
  await runConfiguredRebuild({
    command: path.join(os.tmpdir(), 'knolo-missing-rebuild-command'),
    args: ['x'],
    timeoutMs: 30_000,
  });
});
