// Tests for scripts/check-example-configs.mjs
// Run: node --test scripts/check-example-configs.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkDocument,
  checkEntry,
  checkPinsInText,
  knoloEntries,
  parseJsonc,
} from './check-example-configs.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-example-configs.mjs');

const pinned = (extra = {}) => ({
  command: 'npx',
  args: ['-y', '@knolo/mcp@0.2.7', '--config', '/etc/knolo-mcp.json'],
  ...extra,
});

test('accepts an mcpServers shape with a pinned package', () => {
  const doc = { mcpServers: { knolo: pinned() } };
  assert.deepEqual(checkDocument('a.json', doc)[0].violations, []);
});

test('accepts the Crush mcp shape', () => {
  const doc = { mcp: { knolo: { type: 'stdio', ...pinned(), timeout: 30 } } };
  assert.deepEqual(checkDocument('crush/mcp_config.json', doc)[0].violations, []);
});

test('rejects an unpinned package', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp', '--config', '/x.json'] } } };
  const [result] = checkDocument('b.json', doc);
  assert.equal(result.violations.length, 1);
  assert.match(result.violations[0], /unpinned/);
});

test('rejects a relative --config target', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--config', 'knolo-mcp.json'] } } };
  const [result] = checkDocument('c.json', doc);
  assert.match(result.violations[0], /absolute path/);
});

test('rejects --allow-private', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--config', '/x.json', '--allow-private'] } } };
  const [result] = checkDocument('d.json', doc);
  assert.match(result.violations[0], /allow-private/);
});

test('ignores entries that are not Knolo', () => {
  const doc = { mcpServers: { other: { command: 'uvx', args: ['some-server'] } } };
  assert.deepEqual(knoloEntries(doc), []);
  assert.deepEqual(checkDocument('e.json', doc), []);
});

test('strict mode flags a pin that differs from the workspace version', () => {
  const doc = { mcpServers: { knolo: pinned() } };
  const [result] = checkDocument('f.json', doc, '0.2.8');
  assert.match(result.violations[0], /does not match the workspace version 0.2.8/);
});

test('strict mode accepts a matching pin', () => {
  const doc = { mcpServers: { knolo: pinned() } };
  assert.deepEqual(checkDocument('g.json', doc, '0.2.7')[0].violations, []);
});

test('checkEntry reports every violation at once', () => {
  const violations = checkEntry({ command: 'npx', args: ['-y', '@knolo/mcp', '--config', 'rel.json', '--allow-private'] });
  assert.equal(violations.length, 3);
});

test('reads an entry whose command is one argv array', () => {
  const doc = {
    mcp: {
      servers: {
        knolo: {
          type: 'local',
          command: ['npx', '-y', '@knolo/mcp@0.2.7', '--config', '/absolute/knolo-mcp.json'],
        },
      },
    },
  };
  const [result] = checkDocument('opencode.json', doc);
  assert.deepEqual(result.violations, []);
  assert.equal(knoloEntries(doc).length, 1);
  const unpinned = {
    mcp: { servers: { knolo: { command: ['npx', '-y', '@knolo/mcp', '--allow-private'] } } },
  };
  assert.equal(checkDocument('opencode.json', unpinned)[0].violations.length, 2);
});

test('rejects a relative --config in the --config=value form', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--config=knolo.json'] } } };
  assert.match(checkDocument('h.json', doc)[0].violations[0], /absolute path/);
});

test('rejects --allow-private with an attached value', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--allow-private=true'] } } };
  assert.match(checkDocument('i.json', doc)[0].violations[0], /allow-private/);
});

test('does not treat a different package as @knolo/mcp', () => {
  const doc = { mcpServers: { other: { command: 'npx', args: ['-y', '@knolo/mcp-extras@1.0.0'] } } };
  assert.deepEqual(knoloEntries(doc), []);
});

test('accepts a prerelease pin and a Windows absolute config', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7-beta.1', '--config', 'C:\\Users\\me\\knolo-mcp.json'] } } };
  assert.deepEqual(checkDocument('j.json', doc)[0].violations, []);
});

test('parses a JSONC config with comments and trailing commas', () => {
  const text = `{
  // Kilo Code keeps comments in kilo.jsonc
  "mcp": { "servers": { "knolo": {
    "command": ["npx", "-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json",],
  } } },
}`;
  const doc = JSON.parse(parseJsonc(text));
  assert.deepEqual(checkDocument('kilo.jsonc', doc)[0].violations, []);
});

test('flags an unpinned reference in a YAML or TOML config', () => {
  const yaml = 'mcpServers:\n  knolo:\n    command: npx\n    args:\n      - -y\n      - "@knolo/mcp"\n';
  assert.equal(checkPinsInText('librechat.yaml', yaml).violations.length, 1);
  const pinnedToml = 'args = ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]\n';
  assert.deepEqual(checkPinsInText('config.toml', pinnedToml).violations, []);
});

test('the CLI accepts --strict before the examples directory', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-check-'));
  try {
    await mkdir(path.join(root, 'examples', 'demo'), { recursive: true });
    await mkdir(path.join(root, 'packages', 'mcp'), { recursive: true });
    await writeFile(path.join(root, 'packages', 'mcp', 'package.json'), '{"version":"0.2.7"}');
    await writeFile(
      path.join(root, 'examples', 'demo', 'mcp.json'),
      JSON.stringify({ mcpServers: { knolo: pinned() } })
    );
    const result = spawnSync(process.execPath, [script, '--strict', path.join(root, 'examples')], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /"violations": 0/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the CLI exits 1 on an unparsable config and 2 on a missing directory', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-check-'));
  try {
    await mkdir(path.join(root, 'examples', 'broken'), { recursive: true });
    await writeFile(path.join(root, 'examples', 'broken', 'mcp.json'), '{ not json');
    const broken = spawnSync(process.execPath, [script, path.join(root, 'examples')], { encoding: 'utf8' });
    assert.equal(broken.status, 1);
    assert.match(broken.stderr, /cannot be parsed as JSON/);
    const missing = spawnSync(process.execPath, [script, path.join(root, 'absent')], { encoding: 'utf8' });
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /Cannot read examples directory/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects a relative --config target written with an equals sign', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--config=knolo-mcp.json'] } } };
  const [result] = checkDocument('eq.json', doc);
  assert.match(result.violations[0], /absolute path/);
});

test('rejects --allow-private with a value', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--config', '/x.json', '--allow-private=true'] } } };
  const [result] = checkDocument('eq2.json', doc);
  assert.match(result.violations[0], /allow-private/);
});

test('accepts a Windows drive path for --config', () => {
  const doc = { mcpServers: { knolo: { command: 'npx', args: ['-y', '@knolo/mcp@0.2.7', '--config', 'C:\\knolo\\mcp.json'] } } };
  assert.deepEqual(checkDocument('win.json', doc)[0].violations, []);
});

test('strict mode compares against the repository version when the examples directory is elsewhere', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-check-'));
  try {
    const repoRoot = path.resolve(path.dirname(script), '..');
    const workspaceVersion = JSON.parse(
      await readFile(path.join(repoRoot, 'packages', 'mcp', 'package.json'), 'utf8')
    ).version;
    const stale = workspaceVersion.replace(/\d+$/, (digits) => String(Number(digits) + 1));
    await mkdir(path.join(root, 'demo'), { recursive: true });
    await writeFile(
      path.join(root, 'demo', 'mcp.json'),
      JSON.stringify({
        mcpServers: {
          knolo: {
            command: 'npx',
            args: ['-y', `@knolo/mcp@${stale}`, '--config', '/absolute/knolo-mcp.json'],
          },
        },
      })
    );
    const result = spawnSync(process.execPath, [script, '--strict', root], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /does not match the workspace version/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('strict mode fails loudly when no workspace manifest is reachable', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-check-'));
  try {
    await mkdir(path.join(root, 'scripts'), { recursive: true });
    await mkdir(path.join(root, 'examples', 'demo'), { recursive: true });
    await copyFile(script, path.join(root, 'scripts', 'check-example-configs.mjs'));
    await writeFile(
      path.join(root, 'examples', 'demo', 'mcp.json'),
      JSON.stringify({ mcpServers: { knolo: pinned() } })
    );
    const result = spawnSync(
      process.execPath,
      [path.join(root, 'scripts', 'check-example-configs.mjs'), '--strict'],
      { encoding: 'utf8' }
    );
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /cannot compare pins/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
