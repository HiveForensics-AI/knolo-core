// Shared helper for host examples that ship a real host config file.
//
// A host does not run our README. It reads its own config file and starts the
// command that file names. These helpers take that command exactly as the
// config declares it, swap only the two values a reader must replace (the
// published npm package and the placeholder config path), and then drive the
// server the way a host does: initialize, list tools, search, read, verify.
// No model is called and no network is used.
import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
export const mcpVersion = JSON.parse(
  readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
).version;
export const placeholderConfig = '/absolute/knolo-mcp.json';
export const requiredTools = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

/** Write the two-chunk fixture image, policy and absolute knolo-mcp.json. */
export function prepareFixture() {
  const directory = mkdtempSync(path.join(tmpdir(), 'knolo-host-smoke-'));
  const result = spawnSync(
    process.execPath,
    [
      path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
      directory,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
  return {
    directory,
    configPath: result.stdout.trim().split(/\r?\n/).pop(),
    cleanup: () =>
      rmSync(directory, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      }),
  };
}

/**
 * Turn the host's declared launch into a local one. Only two things change:
 * `npx -y @knolo/mcp@<version>` becomes the workspace build of the same
 * server, and the placeholder config path becomes the fixture's path.
 * `spec` is `{ command, args, env }` as the host config states it.
 */
export function localLaunch(spec, configPath) {
  const swap = (value) =>
    String(value).replaceAll(placeholderConfig, configPath);
  const args = (spec.args ?? []).map(swap);
  const env = Object.fromEntries(
    Object.entries(spec.env ?? {}).map(([key, value]) => [key, swap(value)])
  );
  assert.equal(spec.command, 'npx', 'the host config should start npx');
  const pinned = args.findIndex((arg) => arg.startsWith('@knolo/mcp@'));
  assert.notEqual(
    pinned,
    -1,
    'the host config should name @knolo/mcp@<version>'
  );
  return {
    command: process.execPath,
    args: [mcpBin, ...args.slice(pinned + 1)],
    env,
  };
}

/** The config must name the exact version that this checkout publishes. */
export function assertPinnedToCurrentRelease(spec) {
  const named = (spec.args ?? []).find((arg) =>
    String(arg).startsWith('@knolo/mcp@')
  );
  assert.equal(named, `@knolo/mcp@${mcpVersion}`);
}

export function startServer({ command, args, env }) {
  const child = spawn(command, args, {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk.toString('utf8')));
  const lines = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;
  lines.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  return {
    child,
    exited,
    stderr: () => stderr,
    request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Timed out on ${method}. ${stderr}`));
        }, 15000);
        pending.set(id, {
          resolve: (value) => (clearTimeout(timer), resolve(value)),
          reject: (error) => (clearTimeout(timer), reject(error)),
        });
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
        );
      });
    },
    notify(method, params = {}) {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
      );
    },
    async close() {
      lines.close();
      child.stdin.end();
      child.kill();
      await exited;
    },
  };
}

function payloadOf(result) {
  assert.notEqual(result.isError, true, JSON.stringify(result));
  if (result.structuredContent) return result.structuredContent;
  return JSON.parse(result.content.find((block) => block.type === 'text').text);
}

/** Drive the loop a host drives. Returns what a host would show a user. */
export async function runHostLoop(server, clientName) {
  await server.request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: clientName, version: '1.0.0' },
  });
  server.notify('notifications/initialized');

  const listed = await server.request('tools/list');
  const names = listed.tools.map((tool) => tool.name).sort();
  for (const tool of requiredTools)
    assert.ok(names.includes(tool), `missing ${tool}`);
  for (const tool of listed.tools) {
    assert.equal(
      tool.annotations?.readOnlyHint,
      true,
      `${tool.name} must be read-only`
    );
  }

  const search = payloadOf(
    await server.request('tools/call', {
      name: 'knolo_search',
      arguments: { query: 'enterprise refunds' },
    })
  );
  assert.equal(search.hits.length, 1, 'only the refunds chunk matches');
  const [hit] = search.hits;
  assert.match(hit.excerpt, /Annual enterprise refunds/);
  assert.match(hit.receiptId, /^qr_[0-9a-f]+$/);

  const read = payloadOf(
    await server.request('tools/call', {
      name: 'knolo_get',
      arguments: {
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: hit.stateRoot,
      },
    })
  );
  assert.match(JSON.stringify(read), /Annual enterprise refunds/);

  const verify = payloadOf(
    await server.request('tools/call', {
      name: 'knolo_verify',
      arguments: { imageId: hit.imageId },
    })
  );
  assert.equal(verify.results.length, 1);
  assert.equal(verify.results[0].valid, true);
  assert.equal(
    verify.results[0].stateRoot,
    hit.stateRoot,
    'verify checks the state the hit came from'
  );

  const miss = payloadOf(
    await server.request('tools/call', {
      name: 'knolo_search',
      arguments: { query: 'kubernetes ingress' },
    })
  );
  assert.equal(miss.hits.length, 0, 'an unrelated query returns no evidence');

  return { tools: names, hit };
}

/** A relative config path must stop the server before it mounts anything. */
export async function assertRelativeConfigFailsClosed(spec) {
  // Make the config path relative wherever the host config carries it: the
  // `--config` argument, `KNOLO_MCP_CONFIG`, or both.
  const args = spec.args.map((arg, index) =>
    spec.args[index - 1] === '--config' ? 'knolo-mcp.json' : arg
  );
  const env = { ...spec.env };
  if ('KNOLO_MCP_CONFIG' in env) env.KNOLO_MCP_CONFIG = 'knolo-mcp.json';
  const server = startServer({ ...spec, args, env });
  const code = await Promise.race([
    server.exited,
    new Promise((resolve) => setTimeout(() => resolve('still running'), 8000)),
  ]);
  if (code === 'still running') await server.close();
  assert.notEqual(
    code,
    'still running',
    'the server must exit on a relative path'
  );
  assert.notEqual(code, 0);
  assert.match(server.stderr(), /absolute/i);
}
