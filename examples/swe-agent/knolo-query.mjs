#!/usr/bin/env node
// Single-shot bash-friendly CLI wrapper for SWE-agent / mini-swe-agent to
// query @knolo/mcp@0.2.7 over stdio without opening a port or calling a model.
// Usage:
//   KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json node examples/swe-agent/knolo-query.mjs --query "enterprise refunds" --limit 3
// A receipt is an integrity check. It does not mean a claim is proven.
import { spawn } from 'node:child_process';
import path from 'node:path';

const PINNED_MCP_PACKAGE = '@knolo/mcp@0.2.7';
const RECEIPT_DISCLAIMER =
  'A receipt is an integrity check. It does not mean a claim is proven.';

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value) {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeOwn(record, key) {
  try {
    if (!isPlainRecord(record)) return undefined;
    return Object.prototype.hasOwnProperty.call(record, key)
      ? record[key]
      : undefined;
  } catch {
    return undefined;
  }
}

function readEnvString(env, key) {
  try {
    if (env === null || typeof env !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(env, key)) return undefined;
    const val = env[key];
    return typeof val === 'string' && val.trim().length > 0
      ? val.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function parseCliArgs(argv) {
  let query = '';
  let limit = 3;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--query') {
      const next = argv[i + 1];
      if (typeof next !== 'string' || next.trim().length === 0) {
        throw new Error('--query requires a non-empty string.');
      }
      query = next.trim();
      i += 1;
    } else if (token === '--limit') {
      const raw = argv[i + 1];
      if (typeof raw !== 'string' || !/^[1-9][0-9]*$/.test(raw.trim())) {
        throw new Error(
          '--limit must be a positive integer between 1 and 100.'
        );
      }
      const parsed = Number(raw.trim());
      if (
        Object.is(parsed, -0) ||
        !Number.isSafeInteger(parsed) ||
        parsed < 1 ||
        parsed > 100
      ) {
        throw new Error(
          '--limit must be a positive integer between 1 and 100.'
        );
      }
      limit = parsed;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${String(token)}`);
    }
  }
  if (!query) {
    throw new Error('Missing required --query argument.');
  }
  return { query, limit };
}

function extractToolPayload(response) {
  const result = safeOwn(response, 'result');
  if (!isPlainRecord(result)) {
    throw new Error('MCP tool response is missing result.');
  }
  if (safeOwn(result, 'isError') === true) {
    throw new Error(`MCP tool failed: ${JSON.stringify(result)}`);
  }
  const structured = safeOwn(result, 'structuredContent');
  if (isPlainRecord(structured)) return structured;
  const content = safeOwn(result, 'content');
  if (!safeIsArray(content) || content.length === 0) {
    throw new Error('MCP tool response is missing content.');
  }
  const text = isPlainRecord(content[0])
    ? safeOwn(content[0], 'text')
    : undefined;
  if (typeof text !== 'string') throw new Error('MCP tool text missing.');
  return JSON.parse(text);
}

async function main() {
  const { query, limit } = parseCliArgs(process.argv.slice(2));
  const configPath = readEnvString(process.env, 'KNOLO_MCP_CONFIG');
  if (!configPath || !path.isAbsolute(configPath)) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }

  const customCmd = readEnvString(process.env, 'KNOLO_MCP_COMMAND');
  const rawCustomArgs = readEnvString(process.env, 'KNOLO_MCP_ARGS');
  let command = 'npx';
  let args = ['-y', PINNED_MCP_PACKAGE, '--config', configPath];
  if (customCmd) {
    command = customCmd;
    const parsedArgs = rawCustomArgs ? JSON.parse(rawCustomArgs) : [];
    if (
      !safeIsArray(parsedArgs) ||
      !parsedArgs.every((a) => typeof a === 'string')
    ) {
      throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
    }
    args = [...parsedArgs, '--config', configPath];
  }

  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let stdoutBuf = '';
  let stderrBuf = '';
  let exitCode = null;
  let spawnErr = null;
  const messages = [];
  child.on('error', (err) => {
    spawnErr = err;
  });
  child.on('exit', (code) => {
    exitCode = code;
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{')) {
        try {
          messages.push(JSON.parse(trimmed));
        } catch {
          // Ignore non-JSON lines on stdout.
        }
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
  const waitForId = (id, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (spawnErr) {
          clearInterval(timer);
          reject(spawnErr);
          return;
        }
        const found = messages.find((m) => safeOwn(m, 'id') === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (exitCode !== null) {
          clearInterval(timer);
          reject(
            new Error(`knolo-mcp exited (${exitCode}): ${stderrBuf.trim()}`)
          );
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for id=${id}. stderr=${stderrBuf.trim()}`
            )
          );
        }
      }, 20);
    });

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'swe-agent-knolo-cli', version: '0.1.0' },
      },
    });
    const initResp = await waitForId(1);
    if (
      safeOwn(safeOwn(safeOwn(initResp, 'result'), 'serverInfo'), 'name') !==
      'knolo'
    ) {
      throw new Error('Unexpected MCP serverInfo.name');
    }

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const rawTools = safeOwn(safeOwn(listResp, 'result'), 'tools');
    if (!safeIsArray(rawTools)) {
      throw new Error('MCP tools/list response is missing a tools array.');
    }
    const tools = rawTools
      .map((t) => safeOwn(t, 'name'))
      .filter((n) => typeof n === 'string')
      .sort();

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusPayload = extractToolPayload(await waitForId(3));

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: {} },
    });
    const verifyPayload = extractToolPayload(await waitForId(4));

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'knolo_search', arguments: { query, limit } },
    });
    const searchPayload = extractToolPayload(await waitForId(5));
    const hits = safeOwn(searchPayload, 'hits') ?? [];
    const receipts = safeOwn(searchPayload, 'receipts') ?? [];

    let citation = null;
    if (safeIsArray(hits) && hits.length > 0 && isPlainRecord(hits[0])) {
      const top = hits[0];
      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: safeOwn(top, 'imageId'),
            objectId: safeOwn(top, 'objectId'),
            stateRoot: safeOwn(top, 'stateRoot'),
          },
        },
      });
      citation = extractToolPayload(await waitForId(6));
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'swe-agent',
          modelCalled: false,
          tools,
          mounts: safeOwn(statusPayload, 'mounts') ?? [],
          verifyResults: safeOwn(verifyPayload, 'results') ?? [],
          hits,
          receipts,
          citation,
          receiptDisclaimer: RECEIPT_DISCLAIMER,
        },
        null,
        2
      )
    );
  } finally {
    child.stdin.end();
    child.kill();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
