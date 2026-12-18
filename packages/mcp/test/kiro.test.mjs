import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const example = new URL('../../../examples/kiro/', import.meta.url);
const { mcpServers } = JSON.parse(
  await readFile(new URL('mcp.json', example), 'utf8')
);

test('Kiro enables only the pinned stdio server with no automatic approvals', async () => {
  const pkg = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8')
  );
  assert.deepEqual(mcpServers, {
    knolo: {
      command: 'npx',
      args: [
        '-y',
        `@knolo/mcp@${pkg.version}`,
        '--config',
        '/absolute/knolo-mcp.json',
      ],
      disabled: false,
      autoApprove: [],
    },
  });
});

test('Kiro steering is opt-in and carries the search pin into the spec', async () => {
  const steering = await readFile(new URL('knolo.md', example), 'utf8');
  assert.match(steering, /^---\ninclusion: manual\n---\n/);
  assert.match(steering, /knolo_search[\s\S]+knolo_get[\s\S]+stateRoot/);
  assert.match(steering, /imageId.+objectId[\s\S]+receiptId/);
});

test('Kiro rejects a relative Knolo config before accepting tool calls', () => {
  const bin = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.url));
  const result = spawnSync(
    process.execPath,
    [bin, mcpServers.knolo.args[2], 'relative.json'],
    {
      encoding: 'utf8',
      timeout: 15_000,
    }
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /config path must be absolute/);
  assert.equal(result.stdout, '');
});

test('Kiro replays the search, rejects a stale root and leaves no audit files', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'kiro workspace '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const smoke = fileURLToPath(new URL('smoke.mjs', example));
  const result = spawnSync(process.execPath, [smoke], {
    cwd: dir,
    env: { ...process.env, TEMP: dir, TMP: dir, TMPDIR: dir },
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.imageId, 'support-policy');
  assert.match(summary.objectId, /^sha256-[a-f0-9]{64}$/);
  assert.match(summary.stateRoot, /^sha256-[a-f0-9]{64}$/);
  assert.equal(summary.integrity, 'record-and-replay');
  assert.equal(summary.citation, 'knolo-verified-answer-v1');
  assert.deepEqual(await readdir(dir), []);
});
