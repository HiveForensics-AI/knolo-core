/**
 * Offline, model-free smoke test for the Letta Agent SDK Knolo MCP integration.
 *
 * `@letta-ai/letta-agent-sdk@0.8.93` keeps its `connectMcpServers` helper
 * internal (package exports only expose `.` and `./client`) and requires either
 * Letta Cloud or a `@letta-ai/letta-code` app-server harness to open a session.
 * This smoke verifies the exact `mcpServers.knolo` stdio definition produced by
 * `config.mjs` by speaking MCP JSON-RPC directly to the spawned server, then
 * checks tool discovery, search, receipt persistence, image verification,
 * exact byte-range retrieval, fail-closed config handling, and unwritable
 * `auditDir` handling (`AUDIT_UNAVAILABLE`). No model is called.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import {
  EXPECTED_TOOLS,
  GRAPH_TOOLS,
  LETTA_SDK_PACKAGE,
  LETTA_SDK_VERSION,
  PUBLISHED_PACKAGE,
  lettaMcpServers,
  lettaToolName,
  mcpConfigPath,
  serverArgs,
} from './config.mjs';

function runToExit(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Timed out waiting for ${command} to exit`));
    }, 10000);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function createMcpSession(serverConfig) {
  const child = spawn(serverConfig.command, serverConfig.args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;

  const rejectAllPending = (reason) => {
    for (const [id, entry] of pending.entries()) {
      pending.delete(id);
      entry.reject(reason);
    }
  };

  child.on('error', (error) => {
    rejectAllPending(error);
  });

  child.on('close', (code) => {
    rejectAllPending(
      new Error(
        `MCP server exited unexpectedly (code ${code}): ${stderr.trim()}`
      )
    );
  });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) {
        entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      } else {
        entry.resolve(msg.result);
      }
    }
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}: ${stderr.trim()}`));
      }, 10000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async function initialize() {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'knolo-letta-smoke', version: '1.0.0' },
    });
    notify('notifications/initialized');
  }

  async function close() {
    rl.close();
    if (!child.killed) {
      child.kill();
    }
  }

  return {
    initialize,
    request,
    close,
    getStderr: () => stderr,
  };
}

function toolText(result) {
  const blocks = Array.isArray(result?.content) ? result.content : [];
  return blocks
    .filter((block) => block && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n');
}

function toolBody(result) {
  assert.ok(result && typeof result === 'object', 'tool returned non-object');
  assert.notEqual(
    result.isError,
    true,
    `tool returned error: ${JSON.stringify(result)}`
  );
  if (
    result.structuredContent &&
    typeof result.structuredContent === 'object' &&
    !Array.isArray(result.structuredContent)
  ) {
    return result.structuredContent;
  }
  const text = toolText(result);
  const parsed = JSON.parse(text);
  assert.ok(
    parsed && typeof parsed === 'object' && !Array.isArray(parsed),
    `tool result is not a JSON object: ${text}`
  );
  return parsed;
}

function assertConfigBuilderFailClosed() {
  assert.throws(
    () => mcpConfigPath({}),
    /KNOLO_MCP_CONFIG/,
    'missing KNOLO_MCP_CONFIG must fail closed'
  );
  assert.throws(
    () => mcpConfigPath({ KNOLO_MCP_CONFIG: 'relative/knolo-mcp.json' }),
    /absolute/,
    'relative KNOLO_MCP_CONFIG must fail closed'
  );
  assert.throws(
    () => serverArgs({ KNOLO_MCP_ARGS: 'not-json' }),
    /JSON array/,
    'invalid KNOLO_MCP_ARGS must fail closed'
  );
  const samplePath = path.resolve(path.sep, 'absolute', 'knolo-mcp.json');
  const defaultServers = lettaMcpServers(samplePath, {});
  assert.deepEqual(defaultServers, {
    knolo: {
      command: 'npx',
      args: ['-y', PUBLISHED_PACKAGE, '--config', samplePath],
    },
  });
}

async function assertServerStartupFailClosed() {
  const command = process.env.KNOLO_MCP_COMMAND ?? 'npx';
  const baseArgs = serverArgs(process.env);
  const cleanEnv = { ...process.env };
  delete cleanEnv.KNOLO_MCP_CONFIG;

  // 1. Missing --config and missing KNOLO_MCP_CONFIG must exit non-zero.
  const noConfig = await runToExit(command, [...baseArgs], cleanEnv);
  assert.notEqual(
    noConfig.code,
    0,
    'knolo-mcp must fail closed when no config is provided'
  );

  // 2. Relative --config path must exit non-zero.
  const relConfig = await runToExit(
    command,
    [...baseArgs, '--config', 'knolo-mcp.json'],
    cleanEnv
  );
  assert.notEqual(
    relConfig.code,
    0,
    'knolo-mcp must fail closed on a relative --config path'
  );

  // 3. Nonexistent absolute --config file must exit non-zero.
  const missingPath = path.join(
    tmpdir(),
    `knolo-letta-missing-${process.pid}-${Date.now()}.json`
  );
  const missingConfig = await runToExit(
    command,
    [...baseArgs, '--config', missingPath],
    cleanEnv
  );
  assert.notEqual(
    missingConfig.code,
    0,
    'knolo-mcp must fail closed when the config file does not exist'
  );
}

async function assertSearchVerifyAndQuote(configPath) {
  const servers = lettaMcpServers(configPath, process.env);
  const session = createMcpSession(servers.knolo);
  try {
    await session.initialize();

    const listed = await session.request('tools/list');
    const names = (listed.tools ?? []).map((tool) => tool.name).sort();
    assert.deepEqual(names, EXPECTED_TOOLS, `unexpected tools: ${names}`);
    for (const graphTool of GRAPH_TOOLS) {
      assert.ok(
        !names.includes(graphTool),
        `unexpected graph tool ${graphTool}`
      );
    }

    const statusBody = toolBody(
      await session.request('tools/call', {
        name: 'knolo_status',
        arguments: {},
      })
    );
    assert.ok(
      Array.isArray(statusBody.mounts) && statusBody.mounts.length >= 1,
      `unexpected status body: ${JSON.stringify(statusBody)}`
    );

    const searchBody = toolBody(
      await session.request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      })
    );
    const hits = searchBody.hits;
    const receipts = searchBody.receipts;
    assert.ok(Array.isArray(hits) && hits.length === 1, 'expected 1 hit');

    const hit = hits[0];
    const excerpt = String(hit.excerpt ?? '');
    assert.ok(
      excerpt.includes('Annual enterprise refunds'),
      `unexpected excerpt: ${excerpt}`
    );
    assert.ok(
      typeof hit.objectId === 'string' && hit.objectId.length > 0,
      'missing objectId'
    );
    assert.ok(
      typeof hit.stateRoot === 'string' && hit.stateRoot.startsWith('sha256-'),
      `invalid stateRoot: ${hit.stateRoot}`
    );
    assert.ok(
      Array.isArray(receipts) && receipts.length > 0,
      'missing receipts'
    );

    const receiptId = receipts[0]?.receiptId;
    assert.ok(
      typeof receiptId === 'string' && receiptId.startsWith('qr_'),
      `invalid receiptId: ${receiptId}`
    );

    // Verify the written audit receipt on disk.
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(typeof config.auditDir, 'string', 'missing auditDir');
    const receipt = JSON.parse(
      await readFile(path.join(config.auditDir, `${receiptId}.json`), 'utf8')
    );
    assert.equal(
      receipt.version,
      'openclaw-knolo-query-v1',
      `unexpected receipt version: ${receipt.version}`
    );
    assert.equal(receipt.hitCount, 1, `unexpected hitCount: ${receipt.hitCount}`);

    // Verify the pinned image through knolo_verify.
    const verifyBody = toolBody(
      await session.request('tools/call', {
        name: 'knolo_verify',
        arguments: { imageId: hit.imageId },
      })
    );
    assert.ok(
      Array.isArray(verifyBody.results) && verifyBody.results.length === 1,
      `unexpected verify body: ${JSON.stringify(verifyBody)}`
    );
    assert.equal(verifyBody.results[0].valid, true);
    assert.equal(verifyBody.results[0].stateRoot, hit.stateRoot);

    // Verify the cited byte range through knolo_get.
    const getBody = toolBody(
      await session.request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: hit.stateRoot,
          start: hit.start,
          end: hit.end,
        },
      })
    );
    assert.equal(getBody.content, excerpt, 'knolo_get byte range must match excerpt');

    return {
      tools: names,
      lettaTools: names.map(lettaToolName),
      excerpt,
      receiptId,
      receiptVersion: receipt.version,
    };
  } finally {
    await session.close();
  }
}

async function assertAuditUnavailable(configPath) {
  const scratchDir = await mkdtemp(path.join(tmpdir(), 'knolo-letta-audit-'));
  try {
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    const blocker = path.join(scratchDir, 'not-a-directory');
    await writeFile(blocker, 'blocked', 'utf8');
    config.auditDir = path.join(blocker, 'audit');
    const blockedConfigPath = path.join(scratchDir, 'knolo-mcp-blocked.json');
    await writeFile(blockedConfigPath, JSON.stringify(config), 'utf8');

    const servers = lettaMcpServers(blockedConfigPath, process.env);
    const session = createMcpSession(servers.knolo);
    try {
      await session.initialize();
      const result = await session.request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'refunds', limit: 1 },
      });
      const text = toolText(result);
      assert.ok(
        text.includes('AUDIT_UNAVAILABLE'),
        `expected AUDIT_UNAVAILABLE, got: ${text}`
      );
    } finally {
      await session.close();
    }
  } finally {
    await rm(scratchDir, { recursive: true, force: true });
  }
}

async function main() {
  assertConfigBuilderFailClosed();
  const configPath = mcpConfigPath(process.env);
  await assertServerStartupFailClosed();
  const summary = await assertSearchVerifyAndQuote(configPath);
  await assertAuditUnavailable(configPath);

  process.stdout.write(
    `${JSON.stringify({
      lettaSdk: `${LETTA_SDK_PACKAGE}@${LETTA_SDK_VERSION}`,
      ...summary,
      verified: true,
      quoteVerified: true,
      failClosedChecked: true,
      auditUnavailableChecked: true,
      modelCalled: false,
    })}\n`
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
