// Run: node --test examples/deepchat/config-check.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkDeepChatConfig } from './config-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shipped = JSON.parse(await readFile(path.join(here, 'mcp_config.json'), 'utf8'));
const clone = () => JSON.parse(JSON.stringify(shipped));

test('shipped mcp_config.json passes', () => {
  assert.equal(checkDeepChatConfig(shipped).ok, true);
});
test('floating latest / unpinned package is rejected', () => {
  const c = clone(); c.mcpServers.knolo.args[1] = '@knolo/mcp@latest';
  assert.throws(() => checkDeepChatConfig(c), /pin/);
});
test('relative --config path is rejected, Windows absolute is accepted', () => {
  const c = clone(); c.mcpServers.knolo.args[3] = 'knolo-mcp.json';
  assert.throws(() => checkDeepChatConfig(c), /absolute/);
  const w = clone(); w.mcpServers.knolo.args[3] = 'C:\\Users\\me\\knolo-mcp.json';
  assert.equal(checkDeepChatConfig(w).ok, true);
});
test('extra servers and embedded env secrets are rejected', () => {
  const c = clone(); c.mcpServers.other = { command: 'x' };
  assert.throws(() => checkDeepChatConfig(c), /exactly one/);
  const e = clone(); e.mcpServers.knolo.env = { TOKEN: 'x' };
  assert.throws(() => checkDeepChatConfig(e), /secrets/);
});
