#!/usr/bin/env node
/**
 * Offline end-to-end smoke test for the Sourcegraph Cody `@knolo/mcp` config.
 *
 * Verifies:
 *  1. `examples/cody/settings.json` defines `cody.mcpServers.knolo` pinned to `@knolo/mcp@0.2.5`.
 *  2. Launching `@knolo/mcp` fails closed on both a missing config path and a tampered SHA-256 pin.
 *  3. Mounting `examples/glama/demo.v5` over stdio supports `initialize`, `tools/list`,
 *     `knolo_status`, `knolo_verify`, `knolo_search` (writing a `qr_` receipt), and `knolo_get`.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const SETTINGS_PATH = path.join(HERE, 'settings.json');
const GLAMA_DIR = path.join(REPO_ROOT, 'examples/glama');
const DEMO_V5 = path.join(GLAMA_DIR, 'demo.v5');
const DEMO_PINS = path.join(GLAMA_DIR, 'pins.json');
const DEMO_POLICY = path.join(GLAMA_DIR, 'policy.json');
const MCP_BIN = path.join(REPO_ROOT, 'packages/mcp/bin/knolo-mcp.mjs');

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function runExpectFailClosed(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP_BIN, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(
        new Error(`Timed out waiting for fail-closed exit: ${args.join(' ')}`)
      );
    }, 10_000);
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

function createMcpClient(configPath) {
  const child = spawn(process.execPath, [MCP_BIN, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const pending = new Map();
  let nextId = 1;
  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const msg = JSON.parse(trimmed);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });

  function request(method, params = {}) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(`MCP request timed out (${method}). stderr=${stderr}`)
        );
      }, 10_000);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
    );
  }

  async function close() {
    rl.close();
    child.stdin.end();
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const t = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 3000);
      child.once('exit', () => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  return { request, notify, close };
}

function parseToolPayload(result) {
  assert.ok(
    !result.isError,
    `Expected ok tool result, got: ${JSON.stringify(result)}`
  );
  if (
    result.structuredContent &&
    typeof result.structuredContent === 'object'
  ) {
    return result.structuredContent;
  }
  const text = result.content?.[0]?.text;
  assert.equal(typeof text, 'string');
  return JSON.parse(text);
}

async function main() {
  // 1. Validate Sourcegraph Cody settings template
  const settings = JSON.parse(readFileSync(SETTINGS_PATH, 'utf8'));
  const entry = settings['cody.mcpServers']?.knolo;
  assert.ok(entry, 'cody.mcpServers.knolo must be defined');
  assert.equal(entry.command, 'npx');
  assert.deepEqual(entry.args.slice(0, 3), [
    '-y',
    '@knolo/mcp@0.2.5',
    '--config',
  ]);
  assert.ok(
    path.isAbsolute(entry.args[3]),
    'config path placeholder must be absolute'
  );

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-cody-smoke-'));
  try {
    // 2. Fail-closed check: missing config
    const missing = await runExpectFailClosed([
      '--config',
      path.join(tmp, 'does-not-exist.json'),
    ]);
    assert.notEqual(missing.code, 0, 'Missing config must fail closed');

    // 3. Fail-closed check: tampered SHA-256 pin
    const pins = JSON.parse(readFileSync(DEMO_PINS, 'utf8'));
    const realSha = sha256File(DEMO_V5);
    assert.equal(realSha, pins.sha256);
    const badSha = `${realSha[0] === '0' ? '1' : '0'}${realSha.slice(1)}`;
    const auditDir = path.join(tmp, 'audit');
    const tamperedConfigPath = path.join(tmp, 'tampered.json');
    writeFileSync(
      tamperedConfigPath,
      JSON.stringify(
        {
          agentId: 'mcp',
          auditDir,
          mounts: [
            {
              id: 'demo',
              path: DEMO_V5,
              sha256: badSha,
              stateRoot: pins.stateRoot,
              policyPath: DEMO_POLICY,
              agents: ['mcp'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )
    );
    const tampered = await runExpectFailClosed([
      '--config',
      tamperedConfigPath,
    ]);
    assert.notEqual(tampered.code, 0, 'Tampered pin must fail closed');

    // 4. Valid pinned mount + stdio JSON-RPC verification
    const validConfigPath = path.join(tmp, 'knolo-mcp.json');
    writeFileSync(
      validConfigPath,
      JSON.stringify(
        {
          agentId: 'mcp',
          auditDir,
          mounts: [
            {
              id: 'demo',
              path: DEMO_V5,
              sha256: realSha,
              stateRoot: pins.stateRoot,
              policyPath: DEMO_POLICY,
              agents: ['mcp'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )
    );

    const client = createMcpClient(validConfigPath);
    try {
      const initRes = await client.request('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'cody-smoke', version: '0.1.0' },
      });
      assert.ok(initRes.serverInfo?.name);
      client.notify('notifications/initialized', {});

      const listed = await client.request('tools/list', {});
      const toolNames = (listed.tools || []).map((t) => t.name).sort();
      for (const expected of [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]) {
        assert.ok(toolNames.includes(expected), `Missing tool: ${expected}`);
      }

      const status = parseToolPayload(
        await client.request('tools/call', {
          name: 'knolo_status',
          arguments: {},
        })
      );
      assert.equal(status.mounts?.[0]?.imageId, 'demo');

      const verified = parseToolPayload(
        await client.request('tools/call', {
          name: 'knolo_verify',
          arguments: { imageId: 'demo' },
        })
      );
      assert.equal(verified.results?.[0]?.valid, true);

      const search = parseToolPayload(
        await client.request('tools/call', {
          name: 'knolo_search',
          arguments: { query: 'refunds', topK: 3 },
        })
      );
      assert.ok(Array.isArray(search.hits) && search.hits.length >= 1);
      const receiptId = search.receipts?.[0]?.receiptId;
      assert.ok(
        typeof receiptId === 'string' && receiptId.startsWith('qr_'),
        `Expected qr_ receiptId, got ${receiptId}`
      );

      const hit = search.hits[0];
      const fetched = parseToolPayload(
        await client.request('tools/call', {
          name: 'knolo_get',
          arguments: {
            imageId: hit.imageId,
            objectId: hit.objectId,
            stateRoot: hit.stateRoot,
          },
        })
      );
      assert.ok(
        String(fetched.content || '')
          .toLowerCase()
          .includes('30 days'),
        `Expected refund window text, got: ${fetched.content}`
      );

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'cody',
            tools: toolNames,
            verified: verified.results?.[0]?.valid === true,
            receiptId,
            missingConfigFailedClosed: missing.code !== 0,
            tamperedPinFailedClosed: tampered.code !== 0,
          },
          null,
          2
        )
      );
    } finally {
      await client.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
