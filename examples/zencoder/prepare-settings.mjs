// SPDX-License-Identifier: Apache-2.0
// Print a Zencoder VS Code settings fragment; never modify IDE settings.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const settingKey = 'zencoder.mcpServers';
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const template = JSON.parse(await readFile(new URL('./settings.example.json', import.meta.url), 'utf8'));

export async function prepareSettings(configPath, base = {}) {
  assert.equal(typeof configPath, 'string', 'Pass a Knolo MCP config path');
  assert.ok(configPath.trim(), 'Pass a Knolo MCP config path');
  const absolute = path.resolve(configPath);
  assert.ok((await stat(absolute)).isFile(), 'Config must be a file');
  const config = JSON.parse(await readFile(absolute, 'utf8'));
  assert.ok(object(config) && Array.isArray(config.mounts) && config.mounts.length > 0, 'Expected at least one pinned mount');
  assert.ok(!Object.hasOwn(config, 'autoRebuild'), 'This read-only example does not launch autoRebuild commands');
  assert.ok(typeof config.auditDir === 'string' && path.isAbsolute(config.auditDir), 'Use an explicit absolute auditDir for portable receipts');
  for (const mount of config.mounts) {
    assert.ok(object(mount) && typeof mount.path === 'string' && path.isAbsolute(mount.path), 'Use absolute image paths');
    assert.match(mount.sha256, /^[a-f0-9]{64}$/, 'Expected a SHA-256 pin');
    assert.match(mount.stateRoot, /^sha256-[a-f0-9]{64}$/, 'Expected a state root');
    assert.ok(typeof mount.policyPath === 'string' && path.isAbsolute(mount.policyPath), 'Use an absolute policy path');
    assert.ok((await stat(mount.path)).isFile() && (await stat(mount.policyPath)).isFile(), 'Image and policy must be files');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(mount.path)) hash.update(chunk);
    const actual = hash.digest('hex');
    assert.equal(actual, mount.sha256, 'Image byte SHA-256 does not match the supplied pin');
  }
  assert.ok(object(base), 'Settings must be a JSON object');
  const servers = Object.hasOwn(base, settingKey) ? base[settingKey] : {};
  assert.ok(object(servers), 'zencoder.mcpServers must be an object');
  assert.ok(!Object.hasOwn(servers, 'knolo'), 'An existing Knolo entry must be edited deliberately; refusing to replace it');
  const entry = template[settingKey].knolo;
  assert.deepEqual(entry.args, ['-y', '@knolo/mcp@0.2.6', '--config', '/absolute/knolo-mcp.json']);
  return {
    ...base,
    [settingKey]: { ...servers, knolo: { command: entry.command, args: [...entry.args.slice(0, -1), absolute] } },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [configPath, settingsPath, ...extra] = process.argv.slice(2);
  try {
    assert.ok(configPath && !extra.length, 'Usage: node prepare-settings.mjs <knolo-mcp.json> [strict-existing-settings.json]');
    const base = settingsPath ? JSON.parse(await readFile(settingsPath, 'utf8')) : {};
    console.log(JSON.stringify(await prepareSettings(configPath, base), null, 2));
  } catch (error) {
    console.error(`zencoder settings: ${error.message}`);
    process.exitCode = 1;
  }
}
