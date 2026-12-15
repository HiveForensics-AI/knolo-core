#!/usr/bin/env node
/**
 * Offline end-to-end smoke test for the Factory Droid `@knolo/mcp` config.
 *
 * Verifies:
 *  1. `examples/droid/mcp.json` defines `mcpServers.knolo` with `type: "stdio"`,
 *     `disabled: false`, and `@knolo/mcp@0.2.5` with an absolute config path.
 *  2. Launching `@knolo/mcp` fails closed on a missing config path, a tampered
 *     SHA-256 pin, and a tampered `stateRoot` pin.
 *  3. Mounting `examples/glama/demo.v5` over stdio supports `initialize`,
 *     `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search` (writing a
 *     `qr_` receipt), and `knolo_get`.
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
const CONFIG_TEMPLATE_PATH = path.join(HERE, 'mcp.json');
const GLAMA_DIR = path.join(REPO_ROOT, 'examples/glama');
const DEMO_V5 = path.join(GLAMA_DIR, 'demo.v5');
const DEMO_PINS = path.join(GLAMA_DIR, 'pins.json');
const DEMO_POLICY = path.join(GLAMA_DIR, 'policy.json');
const MCP_BIN = path.join(REPO_ROOT, 'packages/mcp/bin/knolo-mcp.mjs');

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function flipFirstHexChar(hex) {
  return `${hex[0] === '0' ? '1' : '0'}${hex.slice(1)}`;
}

function runExpectFailClosed(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP_BIN, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      resolve({ code, stderr });
    });
  });
}

function createMcpClient(configPath) {
  const child = spawn(process.execPath, [MCP_BIN, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let nextId = 1;
  const pending = new Map();
  let stderr = '';

  child.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });

  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        reject(new Error(`MCP error: ${JSON.stringify(message.error)}`));
      } else {
        resolve(message.result);
      }
    }
  });

  child.on('exit', (code) => {
    for (const { reject } of pending.values()) {
      reject(
        new Error(
          `MCP server exited early (code=${code}): ${stderr.trim() || 'no stderr'}`
        )
      );
    }
    pending.clear();
  });

  return {
    request(method, params) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
        );
      });
    },
    notify(method, params) {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
      );
    },
    async close() {
      rl.close();
      child.stdin.end();
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once('exit', resolve);
        setTimeout(() => {
          child.kill('SIGTERM');
          resolve();
        }, 3000);
      });
    },
  };
}

function parseToolPayload(result) {
  assert.ok(result && Array.isArray(result.content), 'missing tool content');
  assert.notEqual(
    result.isError,
    true,
    `tool returned error: ${JSON.stringify(result)}`
  );
  const text = result.content
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n');
  return JSON.parse(text);
}

function writeMountConfig(filePath, { auditDir, sha256, stateRoot }) {
  writeFileSync(
    filePath,
    JSON.stringify(
      {
        agentId: 'mcp',
        auditDir,
        mounts: [
          {
            id: 'demo',
            path: DEMO_V5,
            sha256,
            stateRoot,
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
}

async function main() {
  // 1. Validate Factory Droid mcp.json template
  const config = JSON.parse(readFileSync(CONFIG_TEMPLATE_PATH, 'utf8'));
  const entry = config.mcpServers?.knolo;
  assert.ok(entry, 'mcpServers.knolo must exist');
  assert.equal(entry.type, 'stdio');
  assert.equal(entry.command, 'npx');
  assert.equal(entry.disabled, false);
  assert.deepEqual(entry.args.slice(0, 3), [
    '-y',
    '@knolo/mcp@0.2.5',
    '--config',
  ]);
  assert.ok(
    path.isAbsolute(entry.args[3]),
    'config path placeholder must be absolute'
  );

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-droid-smoke-'));
  try {
    const auditDir = path.join(tmp, 'audit');
    const pins = JSON.parse(readFileSync(DEMO_PINS, 'utf8'));
    const realSha = sha256File(DEMO_V5);
    assert.equal(realSha, pins.sha256);

    // 2. Fail-closed check: missing config
    const missing = await runExpectFailClosed([
      '--config',
      path.join(tmp, 'does-not-exist.json'),
    ]);
    assert.notEqual(missing.code, 0, 'Missing config must fail closed');

    // 3. Fail-closed check: tampered SHA-256 pin
    const tamperedShaConfig = path.join(tmp, 'tampered-sha.json');
    writeMountConfig(tamperedShaConfig, {
      auditDir,
      sha256: flipFirstHexChar(realSha),
      stateRoot: pins.stateRoot,
    });
    const tamperedSha = await runExpectFailClosed([
      '--config',
      tamperedShaConfig,
    ]);
    assert.notEqual(tamperedSha.code, 0, 'Tampered SHA-256 must fail closed');

    // 4. Fail-closed check: tampered stateRoot pin
    const tamperedRootConfig = path.join(tmp, 'tampered-root.json');
    const badStateRoot = `sha256-${flipFirstHexChar(pins.stateRoot.slice('sha256-'.length))}`;
    writeMountConfig(tamperedRootConfig, {
      auditDir,
      sha256: realSha,
      stateRoot: badStateRoot,
    });
    const tamperedRoot = await runExpectFailClosed([
      '--config',
      tamperedRootConfig,
    ]);
    assert.notEqual(
      tamperedRoot.code,
      0,
      'Tampered stateRoot must fail closed'
    );

    // 5. Valid pinned mount + stdio JSON-RPC verification
    const validConfigPath = path.join(tmp, 'knolo-mcp.json');
    writeMountConfig(validConfigPath, {
      auditDir,
      sha256: realSha,
      stateRoot: pins.stateRoot,
    });

    const client = createMcpClient(validConfigPath);
    try {
      const initRes = await client.request('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'droid-smoke', version: '0.1.0' },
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
          arguments: { query: 'refunds', limit: 3 },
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
            host: 'droid',
            tools: toolNames,
            verified: verified.results?.[0]?.valid === true,
            receiptId,
            missingConfigFailedClosed: missing.code !== 0,
            tamperedPinFailedClosed: tamperedSha.code !== 0,
            tamperedStateRootFailedClosed: tamperedRoot.code !== 0,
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
