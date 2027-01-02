// Offline smoke test for examples/google_adk_go/mcp.json.
//
// Deterministic, offline, Node.js built-ins only. It validates the mcp.json
// shape and pin, confirms the server fails closed on a missing config, then
// speaks JSON-RPC over stdio to the workspace @knolo/mcp server against the
// pinned examples/glama image and asserts initialize, tools/list, knolo_status,
// knolo_search (imageIds), knolo_get, knolo_verify, and a qr_ receipt on disk.
//
// The Go agent itself is not compiled here: main.go has no go build in this
// repository, so the summary reports "goCompiled": false.
//
// Usage: node examples/google_adk_go/smoke.mjs
// Exits 0 only when every check passes.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const PINNED_PACKAGE = '@knolo/mcp@0.2.6';
const PINNED_SHA256 = '69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558';
const PINNED_STATE_ROOT = 'sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e';
const IMAGE_ID = 'glama-demo';
const AGENT_ID = 'google_adk_go';

// Depth-first search for the first string value under any of the given keys.
const findKey = (value, keys, seen = new Set()) => {
  if (value === null || typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (!Array.isArray(value)) {
    for (const key of keys) {
      const found = value[key];
      if (typeof found === 'string' && found.length > 0) return found;
    }
  }
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    const found = findKey(child, keys, seen);
    if (found !== undefined) return found;
  }
  return undefined;
};

// Pull the structured body out of an MCP tools/call result.
const bodyOf = (result) => {
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const text = (result?.content ?? [])
    .filter((item) => item?.type === 'text' && typeof item.text === 'string')
    .map((item) => item.text)
    .join('\n');
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Fall through: some payloads are prose plus a receipt id.
  }
  return { text };
};

const main = async () => {
  // --- mcp.json shape -------------------------------------------------------
  const example = JSON.parse(await readFile(path.join(here, 'mcp.json'), 'utf8'));
  const server = example?.mcpServers?.knolo;
  assert.ok(server, 'mcp.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx', 'google_adk_go example must start npx');
  assert.ok(
    Array.isArray(server.args) && server.args.includes(PINNED_PACKAGE),
    `google_adk_go example must pin ${PINNED_PACKAGE}`
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 && typeof exampleConfig === 'string' && path.posix.isAbsolute(exampleConfig),
    'google_adk_go --config path must be absolute'
  );

  // --- main.go must launch the same pinned server ---------------------------
  const goSource = await readFile(path.join(here, 'main.go'), 'utf8');
  assert.ok(
    goSource.includes(PINNED_PACKAGE),
    `main.go must reference ${PINNED_PACKAGE}`
  );

  // --- pinned fixture -------------------------------------------------------
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(await readFile(path.join(demoDir, 'pins.json'), 'utf8'));
  assert.equal(pins.sha256, PINNED_SHA256, 'examples/glama pins.json sha256 drifted');
  assert.equal(pins.stateRoot, PINNED_STATE_ROOT, 'examples/glama pins.json stateRoot drifted');

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-adk-go-smoke-'));
  let failure = null;
  const checks = [];
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          agentId: AGENT_ID,
          auditDir,
          mounts: [
            {
              id: IMAGE_ID,
              path: path.join(demoDir, 'demo.v5'),
              sha256: pins.sha256,
              stateRoot: pins.stateRoot,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: [AGENT_ID],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );

    // Fail-closed: a missing config must exit non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');
    checks.push('missing-config-fail-closed');

    // Drive the workspace MCP server over stdio.
    const child = spawn(process.execPath, [bin, '--config', configPath], {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdoutBuf = '';
    let stderrBuf = '';
    const messages = [];
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('{')) messages.push(JSON.parse(trimmed));
      }
    });
    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk;
    });
    const exited = new Promise((resolve) => child.on('exit', resolve));

    const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
    const waitForId = (id, timeoutMs = 20000) =>
      new Promise((resolve, reject) => {
        const start = Date.now();
        const timer = setInterval(() => {
          const found = messages.find((msg) => msg.id === id);
          if (found) {
            clearInterval(timer);
            resolve(found);
          } else if (Date.now() - start > timeoutMs) {
            clearInterval(timer);
            reject(new Error(`Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`));
          }
        }, 20);
      });
    const call = async (id, name, args) => {
      send({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
      const response = await waitForId(id);
      assert.ok(!response.error, `${name} should not return a JSON-RPC error: ${JSON.stringify(response.error)}`);
      assert.notEqual(response.result?.isError, true, `${name} returned isError: ${JSON.stringify(response.result)}`);
      return response.result;
    };

    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'google-adk-go-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');
      checks.push('initialize');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });

      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const tools = ((await waitForId(2)).result?.tools ?? []).map((t) => t.name).sort();
      for (const name of ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']) {
        assert.ok(tools.includes(name), `missing tool ${name}`);
      }
      checks.push('tools/list');

      await call(3, 'knolo_status', {});
      checks.push('knolo_status');

      const search = bodyOf(
        await call(4, 'knolo_search', {
          query: 'knolo',
          imageIds: [IMAGE_ID],
          limit: 3,
        })
      );
      const searchText = JSON.stringify(search);
      const receiptMatch = searchText.match(/qr_[a-f0-9]{24}/);
      assert.ok(receiptMatch, 'knolo_search must return a qr_ receipt');
      const receiptId = receiptMatch[0];
      checks.push('knolo_search');

      const objectId = findKey(search, ['objectId', 'objectRoot', 'object', 'id']);
      assert.ok(objectId, `knolo_search must return an objectId; got ${searchText.slice(0, 400)}`);
      const stateRoot = findKey(search, ['stateRoot']) ?? pins.stateRoot;

      await call(5, 'knolo_get', { imageId: IMAGE_ID, objectId, stateRoot });
      checks.push('knolo_get');

      await call(6, 'knolo_verify', { imageId: IMAGE_ID });
      checks.push('knolo_verify');

      const auditFiles = (await readdir(auditDir)).filter((name) => /^qr_[a-f0-9]{24}\.json$/.test(name));
      assert.ok(auditFiles.includes(`${receiptId}.json`), `auditDir must contain ${receiptId}.json`);
      const receipt = JSON.parse(await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8'));
      assert.equal(receipt.receiptId, receiptId, 'receipt file must record matching receiptId');
      assert.equal(receipt.stateRoot, pins.stateRoot, 'receipt file must record pinned stateRoot');
      checks.push('receipt-on-disk');

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'google_adk_go',
            tools,
            receiptId,
            receiptsOnDisk: auditFiles.length,
            checks,
            goCompiled: false,
            modelCalled: false,
            networkCalls: 0,
          },
          null,
          2
        )
      );
    } finally {
      child.stdin.end();
      child.kill();
      await exited;
    }
  } catch (error) {
    failure = error;
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }

  if (failure) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          host: 'google_adk_go',
          checks,
          goCompiled: false,
          error: failure.message,
        },
        null,
        2
      )
    );
    process.exitCode = 1;
  }
};

await main();
