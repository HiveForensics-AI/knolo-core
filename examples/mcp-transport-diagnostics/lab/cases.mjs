// Every fault the pack documents, as something you can run.
//
// Each case injects one fault and returns only what a client can observe.
// Observations are deterministic: no ports, paths, timings or receipt ids.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import {
  bins,
  firstText,
  root,
  withKnolo,
  withStdioClient,
  writeMcpConfig,
} from '../scripts/lib.mjs';
import { startHttpFixture } from './http-fixture.mjs';

const MODERN = '2026-07-28';
const LEGACY = '2025-11-25';
const fixture = path.join(root, 'lab/fixture-server.mjs');
const AUTO = { versionNegotiation: { mode: 'auto' } };
const PINNED = { versionNegotiation: { mode: { pin: MODERN } } };
// Long enough for a cold Node start, short enough to wait out a real hang.
const HANG_MS = 4000;

function describeError(error) {
  const cause = error.cause?.cause?.code ?? error.cause?.code;
  return {
    error: error.constructor.name,
    ...(error.code === undefined ? {} : { code: error.code }),
    message: error.message,
    ...(cause === undefined ? {} : { cause }),
  };
}

/** Connect to a stdio server and report the outcome. */
async function connectStdio(params, options = {}) {
  const { stderrShows, use, ...rest } = options;
  try {
    return await withStdioClient(
      params,
      async (client) => ({
        connected: client.getNegotiatedProtocolVersion(),
        ...(use ? await use(client) : {}),
      }),
      rest
    );
  } catch (error) {
    const seen = describeError(error);
    if (stderrShows === undefined) return seen;
    const line = error.serverStderr
      .split(/\r?\n/u)
      .find((entry) => entry.includes(stderrShows));
    return { ...seen, serverStderr: line ? stderrShows : null };
  }
}

const fixtureCase = (mode, options) => () =>
  connectStdio({ args: [fixture, mode] }, options);

async function callTool(name, args, options) {
  return withStdioClient({ args: [fixture, 'healthy'] }, async (client) => {
    try {
      const result = await client.callTool({ name, arguments: args }, options);
      return { isError: result.isError === true, text: firstText(result) };
    } catch (error) {
      return describeError(error);
    }
  });
}

const envelope = (version = MODERN) => ({
  'io.modelcontextprotocol/protocolVersion': version,
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'lab', version: '1.0.0' },
});
const listTools = (version) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/list',
  params: { _meta: envelope(version) },
});
const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: LEGACY,
    capabilities: {},
    clientInfo: { name: 'lab', version: '1.0.0' },
  },
};
const baseHeaders = {
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json',
};
const modernHeaders = {
  ...baseHeaders,
  'mcp-protocol-version': MODERN,
  'mcp-method': 'tools/list',
};

/** Send one raw HTTP request to a fresh endpoint. */
async function rawHttp({ body, headers, method = 'POST', route = '/mcp' }) {
  const endpoint = await startHttpFixture();
  try {
    const response = await fetch(`${endpoint.origin}${route}`, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let error;
    try {
      error = JSON.parse(text).error;
    } catch {
      // Not every response is a JSON-RPC error. The status still counts.
    }
    return {
      status: response.status,
      ...(error ? { code: error.code, message: error.message } : {}),
    };
  } finally {
    await endpoint.close();
  }
}

async function connectHttp(url, clientOptions = {}) {
  const client = new Client({ name: 'lab', version: '1.0.0' }, clientOptions);
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)), {
      timeout: 20_000,
    });
    return { connected: client.getNegotiatedProtocolVersion() };
  } catch (error) {
    return describeError(error);
  } finally {
    await client.close().catch(() => {});
  }
}

async function strictHttp(clientOptions) {
  const endpoint = await startHttpFixture({ legacy: 'reject' });
  try {
    return await connectHttp(endpoint.url, clientOptions);
  } finally {
    await endpoint.close();
  }
}

/** A loopback URL on which nothing listens. */
async function unusedUrl() {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return `http://127.0.0.1:${port}/mcp`;
}

async function withTempDir(use) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mcp-lab-'));
  try {
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const knoloStartup = (args, stderrShows) =>
  connectStdio({ args: [bins.mcp, ...args] }, { stderrShows });

const knoloMount = (mount, stderrShows) => () =>
  withTempDir((dir) => {
    const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), {
      auditDir: path.join(dir, 'audit'),
      mount,
    });
    return knoloStartup(['--config', config], stderrShows);
  });

const knoloCall = (name, args, blockAudit = false) =>
  withTempDir(async (dir) => {
    const auditDir = path.join(dir, 'audit');
    const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), {
      auditDir,
    });
    return withKnolo(config, async (client) => {
      if (blockAudit) {
        // A regular file where the directory should be. Unlike chmod, this
        // also fails for root and on Windows.
        rmSync(auditDir, { recursive: true, force: true });
        writeFileSync(auditDir, '');
      }
      try {
        const result = await client.callTool({ name, arguments: args });
        const text = firstText(result);
        return result.isError
          ? { isError: true, text }
          : { isError: false, hits: JSON.parse(text).hits?.length };
      } catch (error) {
        return describeError(error);
      }
    });
  });

export const cases = {
  // Launching a local process
  'launch-command-missing': () =>
    connectStdio({ command: 'mcp-lab-no-such-command', args: [] }),
  'launch-script-missing': () =>
    connectStdio(
      { args: ['./mcp-lab-no-such-server.mjs'] },
      { stderrShows: 'Cannot find module' }
    ),
  'launch-exits-early': fixtureCase('exit-early', {
    stderrShows: 'fixture: missing required setting DATABASE_FILE',
  }),
  'launch-env-not-inherited': async () => {
    const read = (env) =>
      connectStdio(
        { args: [fixture, 'healthy'], ...(env ? { env } : {}) },
        {
          use: async (client) => ({
            variable: firstText(
              await client.callTool({
                name: 'read_env',
                arguments: { name: 'MCP_LAB_SETTING' },
              })
            ),
          }),
        }
      );
    process.env.MCP_LAB_SETTING = 'from-parent';
    const [parentOnly, explicit] = await Promise.all([
      read(),
      read({ MCP_LAB_SETTING: 'from-config' }),
    ]);
    return {
      setInParentOnly: parentOnly.variable,
      setInServerConfig: explicit.variable,
    };
  },

  // stdio framing
  'stdio-healthy': fixtureCase('healthy'),
  'stdio-stdout-line': fixtureCase('stdout-line'),
  'stdio-stdout-fragment': fixtureCase('stdout-fragment', { timeout: HANG_MS }),
  'stdio-pretty-json': fixtureCase('pretty-json', { timeout: HANG_MS }),
  'stdio-silent': fixtureCase('silent', { timeout: HANG_MS }),

  // Protocol era, stdio
  'era-default-client-modern-server': fixtureCase('modern-only'),
  'era-auto-client-modern-server': fixtureCase('modern-only', {
    clientOptions: AUTO,
  }),
  'era-auto-client-legacy-server': fixtureCase('legacy-only', {
    clientOptions: AUTO,
  }),
  'era-pinned-client-legacy-server': fixtureCase('legacy-only', {
    clientOptions: PINNED,
  }),

  // Streamable HTTP
  'http-healthy': () => rawHttp({ headers: modernHeaders, body: listTools() }),
  'http-refused': async () => connectHttp(await unusedUrl()),
  'http-wrong-path': () =>
    rawHttp({ route: '/', headers: modernHeaders, body: listTools() }),
  'http-get-endpoint': () =>
    rawHttp({ method: 'GET', headers: { accept: 'text/event-stream' } }),
  'http-legacy-accept-missing': () =>
    rawHttp({
      headers: { 'content-type': 'application/json' },
      body: initialize,
    }),
  'http-content-type-wrong': () =>
    rawHttp({
      headers: { ...modernHeaders, 'content-type': 'text/plain' },
      body: listTools(),
    }),
  'http-method-header-missing': () =>
    rawHttp({
      headers: { ...baseHeaders, 'mcp-protocol-version': MODERN },
      body: listTools(),
    }),
  'http-version-header-mismatch': () =>
    rawHttp({
      headers: { ...modernHeaders, 'mcp-protocol-version': LEGACY },
      body: listTools(),
    }),
  'http-version-unsupported': () =>
    rawHttp({
      headers: { ...modernHeaders, 'mcp-protocol-version': '2099-01-01' },
      body: listTools('2099-01-01'),
    }),
  'http-origin-rejected': () =>
    rawHttp({
      headers: { ...modernHeaders, origin: 'https://untrusted.example' },
      body: listTools(),
    }),
  'http-default-client-modern-server': () => strictHttp(),
  'http-auto-client-modern-server': () => strictHttp(AUTO),

  // Tool calls
  'tool-unknown': () => callTool('no_such_tool', {}),
  'tool-invalid-arguments': () => callTool('echo', { text: 5 }),
  'tool-handler-throws': () => callTool('fail', {}),
  'tool-timeout': () => callTool('hang', {}, { timeout: 500 }),

  // Knolo as the server
  'knolo-config-relative': () =>
    knoloStartup(
      ['--config', 'knolo-mcp.json'],
      'knolo-mcp: QUERY_INVALID: --config requires an absolute path.'
    ),
  'knolo-pin-mismatch': knoloMount(
    { sha256: '0'.repeat(64) },
    'knolo-mcp: IMAGE_INVALID:'
  ),
  'knolo-agent-not-listed': knoloMount(
    { agents: ['someone-else'] },
    "is not listed in any mount's agents array."
  ),
  'knolo-tool-unknown': () => knoloCall('knolo_query', { query: 'stdio' }),
  'knolo-arguments-invalid': () => knoloCall('knolo_search', { q: 'stdio' }),
  'knolo-principal-denied': () =>
    withTempDir((dir) => {
      const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), {
        auditDir: path.join(dir, 'audit'),
        mount: { principal: 'someone:else' },
      });
      return withKnolo(config, async (client) => {
        const result = await client.callTool({
          name: 'knolo_search',
          arguments: { query: 'stdio' },
        });
        return { isError: result.isError === true, text: firstText(result) };
      });
    }),
  'knolo-audit-unavailable': async () => {
    const result = await knoloCall('knolo_search', { query: 'stdio' }, true);
    // The rest of the message is the operating system's, with a local path.
    return { ...result, text: result.text.split(': ', 2).join(': ') };
  },
};
