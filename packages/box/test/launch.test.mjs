import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

// Copy the launcher into a small installed-package layout, with a synthetic
// MCP executable. No real server, user config or network is involved.
async function fixture(t, code) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-launch-'));
  const marker = path.join(home, 'stopped');
  const box = path.join(home, 'node_modules', '@knolo', 'box', 'dist');
  const mcp = path.join(home, 'node_modules', '@knolo', 'mcp', 'bin');
  await mkdir(box, { recursive: true });
  await mkdir(mcp, { recursive: true });
  await writeFile(path.join(home, 'package.json'), '{"type":"module"}');
  await writeFile(path.join(box, '..', 'package.json'), '{"type":"module"}');
  for (const name of ['launch', 'errors']) {
    await copyFile(
      new URL(`../dist/${name}.js`, import.meta.url),
      path.join(box, `${name}.js`)
    );
  }
  await writeFile(
    path.join(mcp, 'knolo-mcp.mjs'),
    `import {writeFileSync} from 'node:fs';
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  writeFileSync(process.argv[3], signal);
  process.exit(0);
});
console.log(JSON.stringify({pid: process.pid}));
${code === undefined ? 'setTimeout(() => process.exit(77), 10000);' : `process.exit(${code});`}
`
  );
  const script = `import {launchMcp} from './node_modules/@knolo/box/dist/launch.js';
const before = ['SIGINT','SIGTERM'].map(s => process.listenerCount(s));
const code = await launchMcp(${JSON.stringify(marker)});
const after = ['SIGINT','SIGTERM'].map(s => process.listenerCount(s));
console.log(JSON.stringify({code,before,after}));
process.exitCode = code;
`;
  const parent = spawn(
    process.execPath,
    ['--input-type=module', '-e', script],
    {
      cwd: home,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  const exited = once(parent, 'exit');
  const closed = once(parent, 'close');
  let output = '';
  let stderr = '';
  let pid;
  let readyResolve;
  const ready = new Promise((resolve) => {
    readyResolve = resolve;
  });
  parent.stdout.on('data', (part) => {
    output += part;
    const line = output.split('\n')[0];
    if (output.includes('\n') && !pid) {
      pid = JSON.parse(line).pid;
      readyResolve();
    }
  });
  parent.stderr.on('data', (part) => {
    stderr += part;
  });
  t.after(async () => {
    if (parent.exitCode === null && parent.signalCode === null)
      parent.kill('SIGKILL');
    if (pid) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    await closed;
    await rm(home, { recursive: true, force: true, maxRetries: 3 });
  });
  // A readiness failure also exits by the test's timeout; the fake child has
  // its own hard stop so even a broken launcher cannot leave it running.
  await ready;
  return {
    parent,
    exited,
    marker,
    async result() {
      await closed;
      assert.equal(stderr, '');
      return JSON.parse(output.trim().split('\n').at(-1));
    },
  };
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(
    `launcher forwards ${signal} sent only to its PID`,
    {
      skip:
        process.platform === 'win32' &&
        'Windows kill does not deliver POSIX signals',
      timeout: 5000,
    },
    async (t) => {
      const f = await fixture(t);
      assert.equal(f.parent.kill(signal), true);
      const [code, receivedSignal] = await f.exited;
      assert.equal(
        receivedSignal,
        null,
        'launcher must wait for the child to stop'
      );
      assert.equal(code, 0);
      assert.equal(await readFile(f.marker, 'utf8'), signal);
      const result = await f.result();
      assert.deepEqual(
        result.after,
        result.before,
        'signal listeners must be removed'
      );
    }
  );
}

test(
  'launcher preserves the child exit code and removes signal listeners',
  {
    timeout: 5000,
  },
  async (t) => {
    const f = await fixture(t, 7);
    const [code, signal] = await f.exited;
    assert.equal(code, 7);
    assert.equal(signal, null);
    const result = await f.result();
    assert.equal(result.code, 7);
    assert.deepEqual(result.after, result.before);
  }
);
