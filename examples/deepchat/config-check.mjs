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
  assert.ok(server.args.includes('@knolo/mcp@0.2.5'), 'must pin @knolo/mcp@0.2.5 (no floating latest)');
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
  return { ok: true, package: '@knolo/mcp@0.2.5', configPath };
}
