// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
const here = import.meta.dirname;
const parser = resolve(process.argv[2]),
  core = resolve(process.argv[3]);
assert.equal(
  createHash('sha256').update(readFileSync(parser)).digest('hex'),
  '70f3c8249ac3e79784c14a84d77e519d9e612de6cbd2bd7823cf79d73d800645'
);
assert.equal(
  createHash('sha256').update(readFileSync(core)).digest('hex'),
  'b0d0129b035401b1feb7e9307e83b14c42d30ed9c62ca0144516bd56fe07fbb6'
);
const { parseMcpJsonImport } = await import(pathToFileURL(parser));
assert.equal(
  parseMcpJsonImport({ mcpServers: { Knolo: { type: 'stdio', command: '' } } })
    .isValid,
  false
);
const home = mkdtempSync(join(tmpdir(), 'knolo-aion-'));
const env = { HOME: home, PATH: '/usr/bin:/bin', USERPROFILE: home };
const node = (name, ...args) =>
  execFileSync(process.execPath, [join(here, name), ...args], {
    encoding: 'utf8',
    timeout: 30000,
    env: {
      ...env,
      ...(process.env.MCP_BIN ? { MCP_BIN: resolve(process.env.MCP_BIN) } : {}),
    },
  });
let child, exit;
try {
  console.log(node('fixture.mjs', home).trim());
  const good = join(home, '.knolo/box/knolo-mcp-shared.json');
  function parse(file, observe = true) {
    const config = JSON.parse(node('config.mjs', file));
    const raw = config.mcpServers.Knolo;
    const plain = parseMcpJsonImport(config);
    assert.equal(plain.isValid, true);
    assert.deepEqual(plain.servers[0].transport, {
      ...raw,
      type: 'stdio',
      env: {},
    });
    // Observe the real server process, without changing the JSON-RPC stream.
    if (observe)
      raw.args.unshift('--import', new URL('./pid.mjs', import.meta.url).href);
    const parsed = parseMcpJsonImport(config);
    assert.equal(parsed.isValid, true);
    const [{ name, description, transport, originalConfig }] = parsed.servers;
    return {
      name,
      description,
      transport,
      original_json: JSON.stringify(originalConfig),
    };
  }
  const server = parse(good, false),
    observed = parse(good),
    bad = parse(join(home, 'bad.json'));
  child = spawn(
    core,
    [
      '--local',
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--data-dir',
      join(home, 'db'),
      '--managed-resources-mode',
      'bundled',
      '--parent-pid',
      String(process.pid),
    ],
    { cwd: home, env, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  exit = once(child, 'exit');
  let logs = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      logs = (logs + chunk).slice(-64000);
    });
  for (
    let i = 0;
    i < 200 && !logs.includes('AIONCORE_READY') && child.exitCode === null;
    i++
  )
    await sleep(100);
  assert.ok(logs.includes('AIONCORE_READY'), 'AionCore startup failed');
  const { host, port } = JSON.parse(
    logs.match(/AIONCORE_LISTENING (\{[^\n]+\})/)[1]
  );
  assert.equal(host, '127.0.0.1');
  async function api(route, body, expected = 200) {
    const res = await fetch('http://127.0.0.1:' + port + '/api/mcp/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    const result = await res.json();
    console.log(route, res.status, result.code ?? '');
    assert.equal(res.status, expected);
    return result;
  }
  await api('servers/import', { servers: [server] });
  const list = await api('servers');
  const saved = list.data.find((s) => s.name === 'Knolo');
  assert.deepEqual({ env: {}, ...saved.transport }, server.transport);
  const tools = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];
  for (const item of [saved, observed, bad, observed]) {
    const fail = item === bad;
    const result = await api('test-connection', item, fail ? 502 : 200);
    if (fail) {
      assert.equal(result.success, false);
      assert.equal(result.code, 'MCP_PROTOCOL_ERROR');
      assert.equal(result.details.stage, 'initialize_response');
      // The host hides stdio stderr. Confirm the underlying reason independently.
      const rejected = spawnSync(
        process.execPath,
        item.transport.args.slice(2),
        { env, encoding: 'utf8', timeout: 10000, input: '' }
      );
      assert.equal(rejected.status, 1);
      assert.match(
        rejected.stderr,
        /IMAGE_INVALID: .*does not match its SHA-256 pin/
      );
      console.log('Confirmed SHA-256 mismatch');
    } else {
      assert.equal(result.data.success, true);
      assert.deepEqual(result.data.tools.map((t) => t.name).sort(), tools);
      console.log('Tools discovered', tools.join(', '));
    }
    if (item === saved) continue;
    const path = item.transport.args.at(-1) + '.pid';
    const pid = Number(readFileSync(path, 'utf8'));
    unlinkSync(path);
    assert.ok(Number.isSafeInteger(pid) && pid > 0);
    for (let i = 0; i < 30; i++) {
      try {
        process.kill(pid, 0);
      } catch (e) {
        if (e.code === 'ESRCH') break;
        throw e;
      }
      await sleep(50);
    }
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
    console.log('Child exited', pid);
  }
  const refreshed = (await api('servers')).data.find((s) => s.id === saved.id);
  console.log('Saved tool count', refreshed.tools?.length);
  assert.deepEqual(refreshed.tools.map((t) => t.name).sort(), tools);
} finally {
  if (child && child.exitCode === null) {
    child.kill();
    await exit;
    console.log('AionCore exited');
  }
  rmSync(home, { recursive: true, force: true });
}

console.log('PASS');
