// Trigger.dev v3/v4 durable task helper for @knolo/mcp@0.2.7 over stdio.
// Validates task payloads fail-closed, spawns the pinned Knolo MCP server
// against an absolute knolo-mcp.json config, runs knolo_status, knolo_verify,
// knolo_search, and optional knolo_get citation retrieval, and returns
// structured evidence hits plus qr_ receipt metadata without calling a model.
// A receipt is an integrity check. It does not mean a claim is proven.
import { spawn } from 'node:child_process';
import path from 'node:path';

export const PINNED_MCP_PACKAGE = '@knolo/mcp@0.2.7';
export const RECEIPT_DISCLAIMER =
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
    if (!isPlainRecord(record)) return { present: false, value: undefined };
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return { present: false, value: undefined };
    }
    return { present: true, value: record[key] };
  } catch {
    throw new Error(`Invalid payload: failed to read property "${key}".`);
  }
}

function safeArrayRead(arr, index) {
  try {
    if (!Object.prototype.hasOwnProperty.call(arr, index)) {
      return { present: false, value: undefined };
    }
    return { present: true, value: arr[index] };
  } catch {
    throw new Error(`Invalid payload: failed to read array index ${index}.`);
  }
}

function safeArrayLength(arr) {
  try {
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      Object.is(len, -0) ||
      !Number.isSafeInteger(len) ||
      len < 0
    ) {
      throw new Error(
        'Invalid payload: array length must be a non-negative safe integer.'
      );
    }
    return len;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Invalid payload:')) {
      throw err;
    }
    throw new Error('Invalid payload: failed to read array length.');
  }
}

export function validateTaskPayload(payload) {
  if (!isPlainRecord(payload)) {
    throw new Error('Invalid payload: expected a plain object.');
  }
  const queryProp = safeOwn(payload, 'query');
  if (
    typeof queryProp.value !== 'string' ||
    queryProp.value.trim().length === 0
  ) {
    throw new Error('Invalid payload: query must be a non-empty string.');
  }

  let limit = 3;
  const limitProp = safeOwn(payload, 'limit');
  if (limitProp.present && limitProp.value !== undefined) {
    const rawLimit = limitProp.value;
    if (
      typeof rawLimit !== 'number' ||
      Object.is(rawLimit, -0) ||
      !Number.isSafeInteger(rawLimit) ||
      rawLimit < 1 ||
      rawLimit > 100
    ) {
      throw new Error(
        'Invalid payload: limit must be a positive safe integer between 1 and 100.'
      );
    }
    limit = rawLimit;
  }

  let imageIds;
  const imageIdsProp = safeOwn(payload, 'imageIds');
  if (imageIdsProp.present && imageIdsProp.value !== undefined) {
    const rawIds = imageIdsProp.value;
    if (!safeIsArray(rawIds)) {
      throw new Error('Invalid payload: imageIds must be an array of strings.');
    }
    const count = safeArrayLength(rawIds);
    if (count === 0 || count > 64) {
      throw new Error(
        'Invalid payload: imageIds must have between 1 and 64 items.'
      );
    }
    imageIds = [];
    for (let i = 0; i < count; i += 1) {
      const entry = safeArrayRead(rawIds, i);
      if (
        !entry.present ||
        typeof entry.value !== 'string' ||
        entry.value.trim().length === 0
      ) {
        throw new Error(
          'Invalid payload: every imageIds entry must be a non-empty string.'
        );
      }
      imageIds.push(entry.value.trim());
    }
  }

  let fetchCitation = true;
  const citeProp = safeOwn(payload, 'fetchCitation');
  if (citeProp.present && citeProp.value !== undefined) {
    if (typeof citeProp.value !== 'boolean') {
      throw new Error('Invalid payload: fetchCitation must be a boolean.');
    }
    fetchCitation = citeProp.value;
  }

  return {
    query: queryProp.value.trim(),
    limit,
    ...(imageIds ? { imageIds } : {}),
    fetchCitation,
  };
}

function extractToolPayload(response) {
  const resultProp = safeOwn(response, 'result');
  if (!isPlainRecord(resultProp.value)) {
    throw new Error('Knolo MCP response is missing a result object.');
  }
  const result = resultProp.value;
  const isErrorProp = safeOwn(result, 'isError');
  if (isErrorProp.value === true) {
    throw new Error(
      `Knolo MCP tool returned an error: ${JSON.stringify(result)}`
    );
  }
  const structuredProp = safeOwn(result, 'structuredContent');
  if (isPlainRecord(structuredProp.value)) {
    return structuredProp.value;
  }
  const contentProp = safeOwn(result, 'content');
  if (
    !safeIsArray(contentProp.value) ||
    safeArrayLength(contentProp.value) === 0
  ) {
    throw new Error('Knolo MCP tool response is missing content.');
  }
  const firstEntry = safeArrayRead(contentProp.value, 0);
  const textProp = safeOwn(firstEntry.value, 'text');
  if (typeof textProp.value !== 'string') {
    throw new Error('Knolo MCP tool response text must be a string.');
  }
  return JSON.parse(textProp.value);
}

export async function runKnoloSearchOverStdio(options) {
  if (!isPlainRecord(options)) {
    throw new Error('Options must be a plain object.');
  }
  const configPathProp = safeOwn(options, 'configPath');
  const configPath = configPathProp.value;
  if (
    typeof configPath !== 'string' ||
    configPath.trim().length === 0 ||
    !path.isAbsolute(configPath)
  ) {
    throw new Error('configPath must be an absolute path to knolo-mcp.json.');
  }

  const payloadProp = safeOwn(options, 'payload');
  const validated = validateTaskPayload(payloadProp.value);

  const commandProp = safeOwn(options, 'command');
  const argsProp = safeOwn(options, 'args');
  const cwdProp = safeOwn(options, 'cwd');
  const timeoutProp = safeOwn(options, 'timeoutMs');

  const command =
    typeof commandProp.value === 'string' && commandProp.value.trim().length > 0
      ? commandProp.value
      : 'npx';
  let args;
  if (safeIsArray(argsProp.value)) {
    const len = safeArrayLength(argsProp.value);
    args = [];
    for (let i = 0; i < len; i += 1) {
      const item = safeArrayRead(argsProp.value, i);
      if (!item.present || typeof item.value !== 'string') {
        throw new Error('args entries must be strings.');
      }
      args.push(item.value);
    }
    args.push('--config', configPath);
  } else {
    args = ['-y', PINNED_MCP_PACKAGE, '--config', configPath];
  }

  const timeoutMs =
    typeof timeoutProp.value === 'number' &&
    !Object.is(timeoutProp.value, -0) &&
    Number.isSafeInteger(timeoutProp.value) &&
    timeoutProp.value >= 1000
      ? timeoutProp.value
      : 30000;

  const child = spawn(command, args, {
    cwd: typeof cwdProp.value === 'string' ? cwdProp.value : process.cwd(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let stderrBuf = '';
  const messages = [];
  let spawnError = null;
  let exitCode = null;

  child.on('error', (err) => {
    spawnError = err;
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
        messages.push(JSON.parse(trimmed));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (msg) => {
    child.stdin.write(`${JSON.stringify(msg)}\n`);
  };
  const waitForId = (id) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (spawnError) {
          clearInterval(timer);
          reject(spawnError);
          return;
        }
        const found = messages.find((msg) => safeOwn(msg, 'id').value === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (exitCode !== null) {
          clearInterval(timer);
          reject(
            new Error(
              `Knolo MCP exited with code ${exitCode} before responding to id=${id}. stderr=${stderrBuf.trim()}`
            )
          );
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for Knolo MCP response id=${id}. stderr=${stderrBuf.trim()}`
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
        clientInfo: { name: 'trigger-dev-knolo-task', version: '0.1.0' },
      },
    });
    const initResp = await waitForId(1);
    const serverName = safeOwn(
      safeOwn(safeOwn(initResp, 'result').value, 'serverInfo').value,
      'name'
    ).value;
    if (serverName !== 'knolo') {
      throw new Error(`Unexpected MCP server name: ${String(serverName)}`);
    }

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const rawTools = safeOwn(safeOwn(listResp, 'result').value, 'tools').value;
    const tools = safeIsArray(rawTools)
      ? rawTools
          .map((item) => safeOwn(item, 'name').value)
          .filter((name) => typeof name === 'string')
          .sort()
      : [];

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

    const searchArgs = {
      query: validated.query,
      limit: validated.limit,
      ...(validated.imageIds ? { imageIds: validated.imageIds } : {}),
    };
    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'knolo_search', arguments: searchArgs },
    });
    const searchPayload = extractToolPayload(await waitForId(5));
    const hits = safeOwn(searchPayload, 'hits').value;
    const receipts = safeOwn(searchPayload, 'receipts').value;

    let citation = null;
    if (
      validated.fetchCitation &&
      safeIsArray(hits) &&
      safeArrayLength(hits) > 0
    ) {
      const topHit = safeArrayRead(hits, 0).value;
      const imageId = safeOwn(topHit, 'imageId').value;
      const objectId = safeOwn(topHit, 'objectId').value;
      const stateRoot = safeOwn(topHit, 'stateRoot').value;
      if (
        typeof imageId === 'string' &&
        typeof objectId === 'string' &&
        typeof stateRoot === 'string'
      ) {
        send({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'knolo_get',
            arguments: { imageId, objectId, stateRoot },
          },
        });
        citation = extractToolPayload(await waitForId(6));
      }
    }

    return {
      host: 'trigger-dev',
      modelCalled: false,
      tools,
      mounts: safeOwn(statusPayload, 'mounts').value ?? [],
      verifyResults: safeOwn(verifyPayload, 'results').value ?? [],
      hits: safeIsArray(hits) ? hits : [],
      receipts: safeIsArray(receipts) ? receipts : [],
      citation,
      receiptDisclaimer: RECEIPT_DISCLAIMER,
    };
  } finally {
    child.stdin.end();
    child.kill();
  }
}

function readEnvString(env, key) {
  try {
    if (env === null || typeof env !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(env, key)) return undefined;
    const value = env[key];
    return typeof value === 'string' && value.trim().length > 0
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

export function createKnoloTriggerTask(defineTask, options = {}) {
  if (typeof defineTask !== 'function') {
    throw new Error(
      'defineTask must be the Trigger.dev v3/v4 task() function.'
    );
  }
  if (!isPlainRecord(options)) {
    throw new Error('Task options must be a plain object.');
  }
  const idProp = safeOwn(options, 'id');
  const taskId =
    typeof idProp.value === 'string' && idProp.value.trim().length > 0
      ? idProp.value.trim()
      : 'knolo-verified-search';

  return defineTask({
    id: taskId,
    retry: {
      maxAttempts: 2,
    },
    run: async (payload, context) => {
      const configPathProp = safeOwn(options, 'configPath');
      const envConfig = readEnvString(process.env, 'KNOLO_MCP_CONFIG');
      const resolvedConfigPath =
        typeof configPathProp.value === 'string' &&
        configPathProp.value.trim().length > 0
          ? configPathProp.value
          : envConfig;

      const result = await runKnoloSearchOverStdio({
        configPath: resolvedConfigPath,
        command: safeOwn(options, 'command').value,
        args: safeOwn(options, 'args').value,
        cwd: safeOwn(options, 'cwd').value,
        timeoutMs: safeOwn(options, 'timeoutMs').value,
        payload,
      });

      const runId = isPlainRecord(context)
        ? safeOwn(safeOwn(context, 'ctx').value, 'run').value
        : undefined;
      return {
        ...result,
        ...(isPlainRecord(runId) &&
        typeof safeOwn(runId, 'id').value === 'string'
          ? { triggerRunId: safeOwn(runId, 'id').value }
          : {}),
      };
    },
  });
}
