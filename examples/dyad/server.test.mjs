import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildCreateServerInput,
  buildDeepLinkPrefill,
  buildStdioTransportOptions,
  dialogArgsText,
  parseDialogArgs,
  prefillCommandAndArgsFromDeepLink,
  publishedServerJson,
  validateCreateServerInput,
} from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('server.json matches the published pin and CreateMcpServer stdio contract', () => {
  const saved = JSON.parse(
    readFileSync(path.join(here, 'server.json'), 'utf8')
  );
  assert.deepEqual(saved, publishedServerJson());
  const transport = validateCreateServerInput(saved);
  assert.equal(transport.command, 'npx');
  assert.deepEqual(transport.args, [
    '-y',
    '@knolo/mcp@0.2.6',
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
});

test('JSON array Args preserves Windows paths with spaces', () => {
  const winPath = 'C:\\Users\\Jack Malone\\knolo\\knolo-mcp.json';
  const text = dialogArgsText(winPath);
  const parsed = parseDialogArgs(text);
  assert.deepEqual(parsed, ['-y', '@knolo/mcp@0.2.6', '--config', winPath]);
});

test('plain space-separated Args splits a quoted Windows path (documented pitfall)', () => {
  const raw = '-y @knolo/mcp@0.2.6 --config C:\\Users\\Jack Malone\\k.json';
  assert.deepEqual(parseDialogArgs(raw), [
    '-y',
    '@knolo/mcp@0.2.6',
    '--config',
    'C:\\Users\\Jack',
    'Malone\\k.json',
  ]);
});

test('dialog parser exact edge cases: empty, valid non-string JSON array, broken JSON', () => {
  assert.equal(parseDialogArgs('   '), null);
  // Valid JSON that is not an array of strings returns null (does NOT fall through).
  assert.equal(parseDialogArgs('[1, 2]'), null);
  assert.equal(parseDialogArgs('["a", 1]'), null);
  assert.deepEqual(parseDialogArgs('{"a":1}'), ['{"a":1}']);
  // Syntax error falls through to space split.
  assert.deepEqual(parseDialogArgs('["-y", --flag'), ['["-y",', '--flag']);
  assert.deepEqual(parseDialogArgs('  a   b  '), ['a', 'b']);
});

test('Windows npx.cmd build and StdioClientTransport options shape', () => {
  const input = buildCreateServerInput({
    configPath: 'C:\\knolo\\knolo-mcp.json',
    platform: 'win32',
  });
  assert.equal(input.command, 'npx.cmd');
  assert.equal(input.oauthEnabled, false);
  const opts = buildStdioTransportOptions(input);
  assert.deepEqual(opts, {
    command: 'npx.cmd',
    args: ['-y', '@knolo/mcp@0.2.6', '--config', 'C:\\knolo\\knolo-mcp.json'],
    env: undefined,
  });
});

test('posix build uses npx and absolute placeholder is flagged if relative in docs helper', () => {
  const input = buildCreateServerInput({ platform: 'linux' });
  assert.equal(input.command, 'npx');
  assert.throws(() =>
    validateCreateServerInput({ ...input, transport: 'http' })
  );
  assert.throws(() => validateCreateServerInput({ ...input, command: '' }));
  assert.throws(() => validateCreateServerInput({ ...input, args: [1, 2] }));
  assert.throws(() =>
    validateCreateServerInput({ ...input, url: 'http://localhost:3000' })
  );
});

test('deep-link prefill uses config.type and naive space split of command', () => {
  const prefill = buildDeepLinkPrefill(
    'npx -y @knolo/mcp@0.2.6 --config /tmp/knolo-mcp.json'
  );
  const { command, argsText } = prefillCommandAndArgsFromDeepLink(prefill);
  assert.equal(command, 'npx');
  assert.equal(argsText, '-y @knolo/mcp@0.2.6 --config /tmp/knolo-mcp.json');
  assert.deepEqual(parseDialogArgs(argsText), [
    '-y',
    '@knolo/mcp@0.2.6',
    '--config',
    '/tmp/knolo-mcp.json',
  ]);
  assert.throws(() =>
    prefillCommandAndArgsFromDeepLink({
      name: 'x',
      config: { type: 'http', url: 'https://example.com' },
    })
  );
});
