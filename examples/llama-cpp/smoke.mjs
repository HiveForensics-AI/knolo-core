// Run from any cwd after building the workspace. Optional argument: an absolute
// path to a trusted llama-server executable for an actual MCP discovery check.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const [binary, ...extra] = process.argv.slice(2);
if (extra.length || (binary !== undefined && !path.isAbsolute(binary))) {
  throw new Error('Usage: node smoke.mjs [absolute path to llama-server]');
}

function run(relative, ...args) {
  const file = fileURLToPath(new URL(relative, import.meta.url));
  return execFileSync(process.execPath, [file, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30000,
    windowsHide: true,
  }).trim();
}

const json = async (file) => JSON.parse(await readFile(file, 'utf8'));

// llama-server discovers tools and closes the child before serving a chat.
// Start in an unrelated directory so an accidental relative path cannot work.
async function withServer({ command, args }, cwd, check) {
  const client = new Client({ name: 'knolo-llama-smoke', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ command, args, cwd }));
    return await check(client);
  } finally {
    await client.close();
  }
}

async function call(client, name, args = {}) {
  const r = await client.callTool({ name, arguments: args });
  assert.ok(!r.isError, r.content[0]?.text);
  return r.structuredContent;
}

async function checkMount(dir, entry) {
  const config = entry.args[2];
  const {
    mounts: [pin],
    auditDir,
  } = await json(config);

  await withServer(entry, dir, async (client) => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);
  });

  const hit = await withServer(entry, dir, async (client) => {
    const { mounts } = await call(client, 'knolo_status');
    assert.equal(mounts[0].status, 'ready');
    assert.equal(mounts[0].stateRoot, pin.stateRoot);
    const { hits } = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
      limit: 1,
    });
    assert.equal(hits.length, 1);
    const [row] = hits;
    assert.equal(
      row.excerpt,
      'Annual enterprise refunds are available within 30 days.'
    );
    assert.equal(row.imageId, pin.id);
    assert.equal(row.stateRoot, pin.stateRoot);
    assert.match(row.receiptId, /^qr_[a-f0-9]+$/);
    return row;
  });

  // Keep the hit across a second restart. Never substitute a newer root.
  await withServer(entry, dir, async (client) => {
    const { imageId, stateRoot, objectId } = hit;
    const ref = { imageId, stateRoot, objectId };
    const item = await call(client, 'knolo_get', ref);
    assert.equal(item.content, hit.excerpt);
    const stale = await client.callTool({
      name: 'knolo_get',
      arguments: { ...ref, stateRoot: 'sha256-' + '0'.repeat(64) },
    });
    assert.equal(stale.isError, true);
    assert.match(stale.content[0].text, /^STATE_ROOT_MISMATCH/);
    const { results } = await call(client, 'knolo_verify', { imageId });
    assert.equal(results[0].valid, true);
    assert.equal(results[0].byteSha256, pin.sha256);
  });

  const audit = await json(path.join(auditDir, hit.receiptId + '.json'));
  assert.equal(audit.receiptId, hit.receiptId);
  assert.equal(audit.stateRoot, hit.stateRoot);
  assert.equal(audit.query, 'enterprise refunds');
  const cli = (...args) =>
    run('../../packages/cli/bin/knolo.mjs', 'receipt', ...args);
  const bundle = path.join(dir, 'bundle.json');
  const data = cli('export', hit.receiptId, '--config', config, '--redact');
  await writeFile(bundle, data, { flag: 'wx' });
  const report = JSON.parse(
    cli('verify', bundle, '--pack', pin.path, '--policy', pin.policyPath)
  );
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.decision, 'allow');
  assert.equal(report.redactedCaller, true);
  assert.equal(report.receiptId, hit.receiptId);
  assert.equal(report.stateRoot, hit.stateRoot);
  const citation = JSON.parse(cli('cite', bundle, '--pack', pin.path));
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.equal(citation.pack.stateRoot, hit.stateRoot);
  assert.equal(citation.pack.byteSha256, pin.sha256);
  console.log(
    'stdio: 4 tools, 30 days, stale root refused, receipt replayed and cited'
  );
}

// Optional version-specific check. llama.cpp reserves /tools for its own UI.
// Observe startup instead. No model, chat, HTTP client or external service.
async function checkHost(dir, file) {
  const key = path.join(dir, 'temporary-key');
  const models = path.join(dir, 'empty');
  await mkdir(models);
  await writeFile(key, randomBytes(32).toString('hex') + '\n', {
    mode: 0o600,
    flag: 'wx',
  });
  const args = [
    '--host',
    '127.0.0.1',
    '--port',
    '0',
    '--offline',
    '--no-ui',
    '--no-ui-mcp-proxy',
    '--no-models-autoload',
    '--models-dir',
    models,
    '--api-key-file',
    key,
    '--mcp-servers-config',
    file,
  ];
  const env = {
    HOME: dir,
    USERPROFILE: dir,
    TEMP: dir,
    TMP: dir,
    TMPDIR: dir,
    LLAMA_CACHE: models,
    HF_HOME: dir,
    HF_HUB_OFFLINE: '1',
    NO_COLOR: '1',
  };
  for (const key of [
    'PATH',
    'SYSTEMROOT',
    'LD_LIBRARY_PATH',
    'DYLD_LIBRARY_PATH',
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const child = spawn(binary, args, {
    cwd: dir,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let timedOut = false;
  let discovered = false;
  let listening = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
  }, 30000);
  function read(chunk) {
    output = (output + chunk).slice(-32768);
    discovered ||= output.includes("MCP warmup: 'shelf' discovered 4 tools");
    listening ||= output.includes('listening on http://127.0.0.1:');
    if (discovered && listening && !child.killed) child.kill();
  }
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  try {
    await once(child, 'close');
  } finally {
    clearTimeout(timeout);
  }
  // Avoid printing the host's logs, which can contain machine-local values.
  assert.ok(!timedOut, 'Host timed out (tested on b13368)');
  assert.ok(discovered, 'MCP discovery failed (tested on b13368)');
  assert.ok(listening, 'Host never reached loopback readiness');
  console.log('llama-server: discovered 4 shelf tools and started on loopback');
}

const dir = await mkdtemp(path.join(tmpdir(), 'knolo llama '));
try {
  const mount = run(
    '../google_adk_python/prepare-fixture.mjs',
    path.join(dir, 'support pack')
  );
  const file = path.join(dir, 'llama-mcp.json');
  run('configure.mjs', mount, file);
  assert.throws(() => run('configure.mjs', mount, file), /EEXIST/);
  assert.throws(() => run('configure.mjs', 'relative.json', file), /Usage:/);
  const {
    mcpServers: { shelf },
  } = await json(file);
  assert.equal(shelf.command, process.execPath);
  assert.ok(path.isAbsolute(shelf.args[0]));
  assert.deepEqual(shelf.args.slice(1), ['--config', mount]);
  assert.equal(shelf.timeout_ms, 30000);
  if (binary) await checkHost(dir, file);
  await checkMount(dir, shelf);
} finally {
  await rm(dir, { recursive: true, force: true });
}
