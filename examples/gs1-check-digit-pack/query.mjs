// Query the mounted pack over stdio MCP and print the receipt id.
// Usage: KNOLO_MCP_CONFIG=<knolo-mcp-shared.json> node examples/gs1-check-digit-pack/query.mjs
// Adapted from examples/windows-node-ci-pack/query.mjs.
import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RECEIPT_ID_PATTERN = /^qr_[0-9a-f]{24}$/;
export const MAX_MCP_LINE_BYTES = 256 * 1024;

function isPlainRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseJsonRpcEnvelope(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return {
      ok: false,
      error: new Error('MCP server returned malformed JSON.'),
    };
  }
  if (!isPlainRecord(message)) {
    return {
      ok: false,
      error: new Error('MCP server returned an invalid JSON-RPC envelope.'),
    };
  }
  if (message.jsonrpc !== '2.0') {
    return {
      ok: false,
      error: new Error(
        'MCP server returned an unsupported JSON-RPC protocol version.'
      ),
    };
  }
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const hasMethod = Object.prototype.hasOwnProperty.call(message, 'method');
  const hasResult = Object.prototype.hasOwnProperty.call(message, 'result');
  const hasError = Object.prototype.hasOwnProperty.call(message, 'error');

  if (hasMethod) {
    if (
      typeof message.method !== 'string' ||
      message.method.length === 0 ||
      hasId ||
      hasResult ||
      hasError
    ) {
      return {
        ok: false,
        error: new Error(
          'MCP server returned an invalid JSON-RPC notification.'
        ),
      };
    }
    return { ok: true, kind: 'notification', message };
  }

  const validId =
    hasId &&
    (typeof message.id === 'string' ||
      (typeof message.id === 'number' && Number.isFinite(message.id)) ||
      message.id === null);
  if (!validId || hasResult === hasError) {
    return {
      ok: false,
      error: new Error('MCP server returned an invalid JSON-RPC response.'),
    };
  }
  if (hasError) {
    if (
      !isPlainRecord(message.error) ||
      typeof message.error.code !== 'number' ||
      !Number.isFinite(message.error.code) ||
      typeof message.error.message !== 'string'
    ) {
      return {
        ok: false,
        error: new Error(
          'MCP server returned an invalid JSON-RPC error object.'
        ),
      };
    }
  }
  return { ok: true, kind: 'response', message };
}

export function validateInitializeResult(result) {
  if (!isPlainRecord(result)) {
    throw new Error('MCP initialize returned an invalid result.');
  }
  if (
    typeof result.protocolVersion !== 'string' ||
    result.protocolVersion.length === 0
  ) {
    throw new Error('MCP initialize result missing protocolVersion.');
  }
  if (!isPlainRecord(result.capabilities)) {
    throw new Error('MCP initialize result missing capabilities object.');
  }
  if (!isPlainRecord(result.capabilities.tools)) {
    throw new Error('MCP server does not advertise tools capability.');
  }
  return result;
}

export function attachBoundedLineReader(
  stream,
  { maxBytes = MAX_MCP_LINE_BYTES, onLine, onError }
) {
  let chunks = [];
  let bufferedBytes = 0;
  let aborted = false;

  function abort(error) {
    if (aborted) return;
    aborted = true;
    chunks = [];
    bufferedBytes = 0;
    onError(error);
  }

  function emitLine(lineBuffer) {
    if (aborted) return;
    let end = lineBuffer.length;
    if (end > 0 && lineBuffer[end - 1] === 0x0d) {
      end -= 1;
    }
    const text = lineBuffer.subarray(0, end).toString('utf8').trim();
    if (!text) return;
    try {
      onLine(text);
    } catch (error) {
      abort(
        error instanceof Error
          ? error
          : new Error('MCP response handler failed.')
      );
    }
  }

  stream.on('data', (chunk) => {
    if (aborted) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let offset = 0;
    while (offset < buf.length && !aborted) {
      const nl = buf.indexOf(0x0a, offset);
      if (nl === -1) {
        const remaining = buf.subarray(offset);
        if (bufferedBytes + remaining.length > maxBytes) {
          abort(
            new Error(
              `MCP response line exceeded maximum allowed size (${maxBytes} bytes).`
            )
          );
          return;
        }
        chunks.push(remaining);
        bufferedBytes += remaining.length;
        return;
      }
      const segment = buf.subarray(offset, nl);
      if (bufferedBytes + segment.length > maxBytes) {
        abort(
          new Error(
            `MCP response line exceeded maximum allowed size (${maxBytes} bytes).`
          )
        );
        return;
      }
      const fullLine =
        chunks.length === 0
          ? segment
          : Buffer.concat([...chunks, segment], bufferedBytes + segment.length);
      chunks = [];
      bufferedBytes = 0;
      offset = nl + 1;
      emitLine(fullLine);
    }
  });

  stream.on('end', () => {
    if (aborted) return;
    if (bufferedBytes > 0) {
      const fullLine = Buffer.concat(chunks, bufferedBytes);
      chunks = [];
      bufferedBytes = 0;
      emitLine(fullLine);
    }
  });

  stream.on('error', (error) => {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : 'unknown';
    abort(new Error(`MCP stdout stream failed (code=${code}).`));
  });
}

export async function runQuery({
  configPath = process.env.KNOLO_MCP_CONFIG,
  query = process.argv.slice(2).join(' ') || 'SSCC check digit',
  mcpBin,
  maxLineBytes = MAX_MCP_LINE_BYTES,
} = {}) {
  if (!configPath) {
    throw new Error(
      'Set KNOLO_MCP_CONFIG to an absolute knolo-mcp-shared.json path.'
    );
  }
  if (!existsSync(configPath)) {
    throw new Error(`KNOLO_MCP_CONFIG file not found: ${configPath}`);
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repo = path.resolve(here, '../..');
  const resolvedMcpBin =
    mcpBin ?? path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
  if (!existsSync(resolvedMcpBin)) {
    throw new Error(
      'Missing MCP binary. Run npm run build --workspace @knolo/mcp first.'
    );
  }

  const child = spawn(
    process.execPath,
    [resolvedMcpBin, '--config', configPath],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
    }
  );
  // Drain stderr without echoing raw child diagnostics on failure.
  child.stderr.resume();

  const pending = new Map();
  let nextId = 1;
  let transportClosed = false;

  function rejectAllPending(error) {
    for (const [id, entry] of pending.entries()) {
      pending.delete(id);
      entry.reject(error);
    }
  }

  function failTransport(error) {
    if (transportClosed) return;
    transportClosed = true;
    rejectAllPending(error);
    try {
      child.stdout.destroy();
    } catch {
      // Ignore cleanup error.
    }
    try {
      child.kill();
    } catch {
      // Ignore cleanup error.
    }
  }

  child.on('error', (error) => {
    failTransport(error);
  });

  child.stdin.on('error', (error) => {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : 'unknown';
    failTransport(new Error(`MCP stdin write failed (code=${code}).`));
  });

  child.on('close', (code, signal) => {
    if (pending.size > 0) {
      rejectAllPending(
        new Error(
          `MCP process exited unexpectedly (code=${code}, signal=${signal})`
        )
      );
    }
  });

  attachBoundedLineReader(child.stdout, {
    maxBytes: maxLineBytes,
    onLine: (line) => {
      const parsed = parseJsonRpcEnvelope(line);
      if (!parsed.ok) {
        failTransport(parsed.error);
        return;
      }
      if (parsed.kind === 'notification') {
        return;
      }
      const message = parsed.message;
      if (pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        if (Object.prototype.hasOwnProperty.call(message, 'error')) {
          entry.reject(
            new Error(`MCP request failed (code=${message.error.code}).`)
          );
        } else {
          entry.resolve(message.result);
        }
      }
    },
    onError: (error) => {
      failTransport(error);
    },
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}`));
      }, 15000);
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
      if (transportClosed || child.stdin.destroyed || !child.stdin.writable) {
        pending.delete(id);
        clearTimeout(timer);
        reject(new Error('MCP stdin is not writable.'));
        return;
      }
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  try {
    const initResult = await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'gs1-check-digit-pack', version: '1.0.0' },
    });
    validateInitializeResult(initResult);
    if (!transportClosed && !child.stdin.destroyed && child.stdin.writable) {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
      );
    }

    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 3 },
    });
    if (!search || typeof search !== 'object') {
      throw new Error('MCP tool knolo_search returned an invalid response.');
    }
    if (search.isError) {
      throw new Error('MCP tool knolo_search returned an error.');
    }

    const text =
      (Array.isArray(search.content) ? search.content : []).find(
        (part) => part && typeof part === 'object' && part.type === 'text'
      )?.text || '';
    let payload = search.structuredContent;
    if (!payload) {
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error('MCP tool knolo_search returned malformed JSON.');
      }
    }
    if (!isPlainRecord(payload)) {
      throw new Error('MCP tool knolo_search returned an invalid payload.');
    }
    if (
      payload.hits !== undefined &&
      (!Array.isArray(payload.hits) ||
        !payload.hits.every((hit) => isPlainRecord(hit)))
    ) {
      throw new Error('MCP tool knolo_search returned invalid hits.');
    }
    const hits = Array.isArray(payload.hits) ? payload.hits : [];
    const receiptId =
      payload.receipts?.[0]?.receiptId ?? hits[0]?.receiptId ?? '';

    if (typeof receiptId !== 'string' || !RECEIPT_ID_PATTERN.test(receiptId)) {
      throw new Error(
        'Invalid or missing receiptId (expected qr_ followed by 24 lowercase hex characters).'
      );
    }

    return {
      query,
      hitCount: payload.hitCount ?? hits.length,
      paths: hits.map(
        (hit) => hit.source || hit.path || hit.meta?.path || hit.objectId
      ),
      objectIds: hits.map((hit) => hit.objectId),
      receiptId,
    };
  } finally {
    transportClosed = true;
    try {
      child.stdout.destroy();
    } catch {
      // Ignore cleanup error.
    }
    try {
      child.kill();
    } catch {
      // Ignore cleanup error.
    }
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runQuery()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
