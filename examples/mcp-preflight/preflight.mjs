#!/usr/bin/env node
/**
 * Start the Knolo MCP server exactly as an MCP config entry describes it and
 * fail unless the expected image is served, verified, at the expected
 * stateRoot.
 *
 *   node preflight.mjs <config.json> --image <id> --state-root <sha256-...>
 *     [--server knolo] [--local-mcp <knolo-mcp.mjs>]
 *     [--knolo-config <knolo-mcp.json>] [--timeout-ms 30000]
 *     [--show-server-output]
 */
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    image: { type: 'string' },
    'state-root': { type: 'string' },
    server: { type: 'string', default: 'knolo' },
    'local-mcp': { type: 'string' },
    'knolo-config': { type: 'string' },
    'timeout-ms': { type: 'string', default: '30000' },
    'show-server-output': { type: 'boolean', default: false },
  },
});

const timeoutMs = Number(values['timeout-ms']);
const STOP_GRACE_MS = 2000;

/** Server output can hold secrets, so it is shown only on request. */
function serverError(reason, output) {
  if (!output.trim()) return new Error(reason);
  return new Error(
    values['show-server-output']
      ? `${reason}\n${output.trim()}`
      : `${reason} (rerun with --show-server-output for details)`
  );
}

async function launchSpec() {
  const [file] = positionals;
  if (!file || !values.image || !values['state-root']) {
    throw new Error(
      'usage: preflight.mjs <config.json> --image <id> --state-root <root>'
    );
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error('--timeout-ms must be a positive integer');
  }
  const entry = JSON.parse(await readFile(file, 'utf8')).mcpServers?.[
    values.server
  ];
  if (typeof entry?.command !== 'string' || !Array.isArray(entry.args)) {
    throw new Error(`no mcpServers.${values.server} with command and args`);
  }
  let { command } = entry;
  let args = [...entry.args];
  if (values['knolo-config']) {
    const at = args.indexOf('--config');
    if (at === -1) throw new Error('entry has no --config argument');
    args[at + 1] = values['knolo-config'];
  }
  if (values['local-mcp']) {
    // Swap `npx -y @knolo/mcp@x` for a local bin; keep the server's own args.
    const at = args.findIndex((arg) => /^@knolo\/mcp(@|$)/.test(arg));
    if (at === -1) throw new Error('entry does not name @knolo/mcp');
    command = process.execPath;
    args = [values['local-mcp'], ...args.slice(at + 1)];
  }
  return {
    command,
    args,
    cwd: entry.cwd,
    env: { ...process.env, ...entry.env },
  };
}

/** Minimal newline-delimited JSON-RPC client over the child's stdio. */
function connect({ command, args, cwd, env }) {
  const child = spawn(command, args, { cwd, env, stdio: 'pipe' });
  const pending = new Map();
  let buffer = '';
  let stderr = '';
  let failure;
  let nextId = 0;

  const fail = (reason, output = stderr) => {
    failure ??= serverError(reason, output);
    for (const { reject } of pending.values()) reject(failure);
    pending.clear();
  };
  child.on('error', (error) => fail(`cannot start server: ${error.message}`));
  child.on('close', (code) => fail(`server exited with ${code}`));
  child.stdin.on('error', () => {});
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr += chunk;
  });
  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines.filter((text) => text.trim())) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        fail('server wrote a non-JSON line to stdout', line);
        return;
      }
      pending.get(message?.id)?.resolve(message);
      pending.delete(message?.id);
    }
  });

  const write = (message) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

  async function request(method, params) {
    if (failure) throw failure;
    const id = ++nextId;
    const response = new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
    write({ id, method, params });
    const timer = setTimeout(
      () => fail(`timed out waiting for ${method}`),
      timeoutMs
    );
    try {
      const { result, error } = await response;
      if (error || result?.isError) {
        throw serverError(`${method} failed`, JSON.stringify(error ?? result));
      }
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Ask the server to stop, then force it, so the preflight always exits. */
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      const timer = setTimeout(() => child.kill('SIGKILL'), STOP_GRACE_MS);
      if (child.pid) await exited;
      clearTimeout(timer);
    }
    // A wrapper such as npx can leave a child holding these pipes open.
    for (const stream of child.stdio) stream.destroy();
  }

  return { request, stop, notify: (method) => write({ method }) };
}

async function main() {
  const session = connect(await launchSpec());
  try {
    await session.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'knolo-preflight', version: '0.0.0' },
    });
    session.notify('notifications/initialized');

    const { tools } = await session.request('tools/list', {});
    const names = tools.map((tool) => tool.name);
    for (const name of [
      'knolo_search',
      'knolo_get',
      'knolo_verify',
      'knolo_status',
    ]) {
      if (!names.includes(name)) throw new Error(`missing tool ${name}`);
    }

    const call = async (name) =>
      (await session.request('tools/call', { name, arguments: {} }))
        .structuredContent;
    const mount = (await call('knolo_status')).mounts.find(
      (item) => item.imageId === values.image
    );
    if (!mount) throw new Error(`image ${values.image} is not mounted`);
    if (mount.stateRoot !== values['state-root']) {
      throw new Error(
        `stateRoot mismatch: served ${mount.stateRoot}, expected ${values['state-root']}`
      );
    }
    const verified = (await call('knolo_verify')).results.find(
      (item) => item.imageId === values.image
    );
    if (verified?.valid !== true) {
      throw new Error(`image ${values.image} did not verify`);
    }
    console.log(`PASS ${values.image} ${mount.stateRoot}`);
  } finally {
    await session.stop();
  }
}

main().catch((error) => {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
});
