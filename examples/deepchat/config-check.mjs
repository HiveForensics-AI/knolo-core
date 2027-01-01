// Pure validation of the shipped DeepChat MCP config block. Kept separate
// from smoke.mjs so it can be unit-tested offline without the workspace
// server: node --test examples/deepchat/config-check.test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';

export function checkDeepChatConfig(example) {
  const servers = example?.mcpServers;
  assert.ok(servers && typeof servers === 'object', 'config must define mcpServers');
  assert.deepEqual(Object.keys(servers), ['knolo'], 'example must ship exactly one server: knolo');
  const server = servers.knolo;
  assert.equal(server.command, 'npx', 'DeepChat example must start npx');
  assert.ok(Array.isArray(server.args), 'args must be an array');
  assert.equal(server.args[0], '-y', 'npx must run non-interactively (-y first)');
  assert.equal(
    server.args.filter((a) => /^@knolo\/mcp(@|$)/.test(a)).length, 1,
    'exactly one @knolo/mcp package arg'
  );
  assert.ok(server.args.includes('@knolo/mcp@0.2.7'), 'must pin @knolo/mcp@0.2.7 (no floating latest)');
  const flags = server.args.filter((a) => a === '--config');
  assert.equal(flags.length, 1, 'exactly one --config flag');
  const configPath = server.args[server.args.indexOf('--config') + 1];
  assert.ok(
    typeof configPath === 'string' &&
      (path.posix.isAbsolute(configPath) || path.win32.isAbsolute(configPath)),
    '--config path must be absolute (POSIX or Windows), DeepChat does not resolve relative paths'
  );
  assert.ok(!('env' in server) || Object.keys(server.env ?? {}).length === 0,
    'example must not embed env values or secrets');
  // Exact shipped shape: no smuggled extra flags, URLs, or shell syntax.
  // DeepChat spawns this command on the user's machine, so anything beyond
  // the four known args is a supply-chain surprise, not a convenience.
  assert.equal(server.args.length, 4,
    'args must be exactly [-y, @knolo/mcp@0.2.7, --config, <abs path>]');
  assert.ok(!/^[a-z][a-z0-9+.-]*:\/\//i.test(configPath),
    '--config must be a local file path, not a URL');
  for (const arg of server.args) {
    assert.ok(typeof arg === 'string' && !/[;&|`$<>\n\r]/.test(arg),
      'args must not contain shell metacharacters');
  }
  const extraKeys = Object.keys(server).filter((k) => !['command', 'args', 'env'].includes(k));
  assert.deepEqual(extraKeys, [], 'no extra server keys beyond command/args/env');
  return { ok: true, package: '@knolo/mcp@0.2.7', configPath };
}
