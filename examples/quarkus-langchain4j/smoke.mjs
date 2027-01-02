// Offline smoke test for Quarkus LangChain4j MCP stdio integration.
// Usage: node examples/quarkus-langchain4j/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { types } from 'node:util';
import {
  parseQuarkusMcpProperties,
  PINNED_MCP_PACKAGE,
} from './properties-validator.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');

const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];
const GRAPH_TOOLS = [
  'knolo_cortex_verify',
  'knolo_kar_evaluate',
  'knolo_kar_verify',
];
const RECEIPT_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';

const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};

async function readJsonFatal(filePath) {
  const bytes = await readFile(filePath);
  return JSON.parse(UTF8_FATAL.decode(bytes));
}

async function readTextFatal(filePath) {
  const bytes = await readFile(filePath);
  return UTF8_FATAL.decode(bytes);
}

function isArraySafe(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value) {
  if (types.isNativeError(value) || types.isPromise(value)) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [FINALIZATION_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  return false;
}

function isPlainRecordSafe(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBrand(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    return OBJ_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function ownGet(obj, key) {
  try {
    return HAS_OWN(obj, key) ? obj[key] : undefined;
  } catch {
    return undefined;
  }
}

function isPositiveSafeInt(value) {
  return (
    typeof value === 'number' &&
    !Object.is(value, -0) &&
    Number.isSafeInteger(value) &&
    value >= 1
  );
}

function extractToolPayload(response) {
  if (!isPlainRecordSafe(response)) {
    throw new Error('MCP response is not a plain object');
  }
  const result = ownGet(response, 'result');
  if (!isPlainRecordSafe(result)) {
    throw new Error('MCP result is not a plain object');
  }
  const structured = ownGet(result, 'structuredContent');
  if (isPlainRecordSafe(structured)) {
    return structured;
  }
  const rawContent = ownGet(result, 'content');
  const content = isArraySafe(rawContent) ? rawContent : [];
  const joined = content
    .map((item) =>
      isPlainRecordSafe(item) && typeof ownGet(item, 'text') === 'string'
        ? ownGet(item, 'text')
        : ''
    )
    .join('\n')
    .trim();
  if (!joined) {
    throw new Error('MCP tool response contained no text payload');
  }
  return JSON.parse(joined);
}

function extractToolText(response) {
  if (!isPlainRecordSafe(response)) {
    return '';
  }
  const result = ownGet(response, 'result');
  if (!isPlainRecordSafe(result)) {
    return '';
  }
  const rawContent = ownGet(result, 'content');
  const content = isArraySafe(rawContent) ? rawContent : [];
  return content
    .map((item) =>
      isPlainRecordSafe(item) && typeof ownGet(item, 'text') === 'string'
        ? ownGet(item, 'text')
        : ''
    )
    .join('\n');
}

function startStdioSession(configPath) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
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
      if (!trimmed.startsWith('{')) continue;
      try {
        messages.push(JSON.parse(trimmed));
      } catch {
        // Ignore non-JSON log lines if any appear.
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };

  const waitForId = (id, timeoutMs = 30000) => {
    assert.ok(isPositiveSafeInt(id), 'JSON-RPC id must be a positive integer');
    assert.ok(
      isPositiveSafeInt(timeoutMs),
      'timeoutMs must be a positive integer'
    );
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg && msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`
            )
          );
        }
      }, 20);
    });
  };

  const close = () => {
    try {
      child.stdin.end();
    } catch {
      // Ignore close errors if child already exited.
    }
    child.kill();
  };

  return { send, waitForId, close };
}

async function runFailClosedChecks(agentId, prefix) {
  const pins = await readJsonFatal(path.join(demoDir, 'pins.json'));
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'does-not-exist.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must exit non-zero');
    assert.equal(missing.stdout, '', 'missing config must not write stdout');

    const relative = spawnSync(
      process.execPath,
      [mcpBin, '--config', './knolo-mcp.json'],
      { cwd: tmpRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      relative.status,
      0,
      'relative config path must exit non-zero'
    );
    assert.equal(relative.stdout, '', 'relative config must not write stdout');

    const badHashPath = path.join(tmpRoot, 'knolo-mcp-bad-hash.json');
    await writeFile(
      badHashPath,
      `${JSON.stringify(
        {
          agentId,
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(demoDir, 'demo.v5'),
              sha256: '0'.repeat(64),
              stateRoot: pins.stateRoot,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: [agentId],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const badHash = spawnSync(
      process.execPath,
      [mcpBin, '--config', badHashPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(badHash.status, 0, 'tampered sha256 pin must fail closed');
    assert.match(
      `${badHash.stdout}\n${badHash.stderr}`,
      /IMAGE_INVALID|sha256|mismatch/i
    );

    const badStatePath = path.join(tmpRoot, 'knolo-mcp-bad-state.json');
    await writeFile(
      badStatePath,
      `${JSON.stringify(
        {
          agentId,
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(demoDir, 'demo.v5'),
              sha256: pins.sha256,
              stateRoot: `sha256-${'0'.repeat(64)}`,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: [agentId],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const badState = spawnSync(
      process.execPath,
      [mcpBin, '--config', badStatePath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      badState.status,
      0,
      'tampered stateRoot pin must fail closed'
    );
    assert.match(
      `${badState.stdout}\n${badState.stderr}`,
      /IMAGE_INVALID|stateRoot|mismatch/i
    );

    const tamperedImagePath = path.join(tmpRoot, 'tampered.v5');
    await copyFile(path.join(demoDir, 'demo.v5'), tamperedImagePath);
    const bytes = await readFile(tamperedImagePath);
    const mutated = Buffer.from(bytes);
    mutated[mutated.length - 1] = mutated[mutated.length - 1] ^ 0x01;
    await writeFile(tamperedImagePath, mutated);

    const badBytesPath = path.join(tmpRoot, 'knolo-mcp-bad-bytes.json');
    await writeFile(
      badBytesPath,
      `${JSON.stringify(
        {
          agentId,
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: tamperedImagePath,
              sha256: pins.sha256,
              stateRoot: pins.stateRoot,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: [agentId],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const badBytes = spawnSync(
      process.execPath,
      [mcpBin, '--config', badBytesPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      badBytes.status,
      0,
      'tampered image bytes must fail closed'
    );
    assert.match(
      `${badBytes.stdout}\n${badBytes.stderr}`,
      /IMAGE_INVALID|sha256|mismatch/i
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
}

test('quarkus-langchain4j application.properties and KnoloAssistant.java pin @knolo/mcp@0.2.7 without secrets', async () => {
  const propsRaw = await readTextFatal(
    path.join(here, 'application.properties')
  );
  const parsed = parseQuarkusMcpProperties(propsRaw, 'knolo');
  assert.equal(parsed.transport, 'stdio');
  assert.equal(parsed.command, 'npx');
  assert.deepEqual(parsed.args, [
    '-y',
    PINNED_MCP_PACKAGE,
    '--config',
    '/absolute/knolo-mcp.json',
  ]);

  const javaSrc = await readTextFatal(path.join(here, 'KnoloAssistant.java'));
  assert.match(javaSrc, /@RegisterAiService/);
  assert.match(javaSrc, /@McpToolBox\("knolo"\)/);
  assert.ok(
    javaSrc.includes(RECEIPT_DISCLAIMER),
    'KnoloAssistant.java must include receipt integrity disclaimer'
  );

  // Adversarial property rejection checks.
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(() => parseQuarkusMcpProperties(revoked.proxy), TypeError);
  assert.throws(
    () =>
      parseQuarkusMcpProperties(
        'quarkus.langchain4j.mcp.knolo.transport-type=http\nquarkus.langchain4j.mcp.knolo.command=npx,-y,@knolo/mcp@0.2.7,--config,/abs/c.json\n'
      ),
    TypeError
  );
  assert.throws(
    () =>
      parseQuarkusMcpProperties(
        'quarkus.langchain4j.mcp.knolo.transport-type=stdio\nquarkus.langchain4j.mcp.knolo.command=npx,-y,@knolo/mcp@0.2.7,--config,./rel.json\n'
      ),
    TypeError
  );
  assert.throws(
    () =>
      parseQuarkusMcpProperties(
        'quarkus.langchain4j.mcp.knolo.transport-type=stdio\nquarkus.langchain4j.mcp.knolo.command=npx,-y,@knolo/mcp@0.2.7,--config,/abs/c.json\nquarkus.langchain4j.openai.api-key=secret\n'
      ),
    TypeError
  );
  assert.throws(
    () =>
      parseQuarkusMcpProperties(
        '__proto__=polluted\nquarkus.langchain4j.mcp.knolo.transport-type=stdio\nquarkus.langchain4j.mcp.knolo.command=npx,-y,@knolo/mcp@0.2.7,--config,/abs/c.json\n'
      ),
    TypeError
  );
});

test('quarkus-langchain4j offline MCP smoke fails closed on missing, relative, and tampered inputs', async () => {
  await runFailClosedChecks('quarkus-langchain4j', 'knolo-quarkus-fail-');
});

test('quarkus-langchain4j offline MCP stdio session lists tools, verifies, searches, gets, and enforces auditDir', async () => {
  const pins = await readJsonFatal(path.join(demoDir, 'pins.json'));
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-quarkus-live-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'quarkus-langchain4j',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['quarkus-langchain4j'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const session = startStdioSession(configPath);
    let summary;
    try {
      session.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'quarkus-langchain4j-smoke', version: '0.0.0' },
        },
      });
      const initResp = await session.waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await session.waitForId(2);
      const toolNames = (listResp.result?.tools ?? [])
        .map((t) => t.name)
        .sort();
      assert.deepEqual(toolNames, EXPECTED_TOOLS);
      for (const graphTool of GRAPH_TOOLS) {
        assert.ok(!toolNames.includes(graphTool));
      }

      session.send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusBody = extractToolPayload(await session.waitForId(3));
      assert.equal(statusBody.mounts[0].stateRoot, pins.stateRoot);

      session.send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyBody = extractToolPayload(await session.waitForId(4));
      assert.equal(verifyBody.results[0].valid, true);

      session.send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            imageIds: ['glama-demo'],
            query: 'enterprise refunds',
            limit: 3,
          },
        },
      });
      const searchBody = extractToolPayload(await session.waitForId(5));
      assert.equal(searchBody.hits.length, 1);
      const hit = searchBody.hits[0];
      assert.match(String(hit.excerpt ?? ''), /Annual enterprise refunds/);
      const receiptId = searchBody.receipts[0].receiptId;
      assert.match(String(receiptId), /^qr_[a-f0-9]{24}$/);

      const receiptJson = await readJsonFatal(
        path.join(auditDir, `${receiptId}.json`)
      );
      assert.equal(receiptJson.version, 'openclaw-knolo-query-v1');

      session.send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: 'glama-demo',
            objectId: hit.objectId,
            stateRoot: hit.stateRoot,
          },
        },
      });
      const getBody = extractToolPayload(await session.waitForId(6));
      assert.match(
        String(getBody.text ?? getBody.content ?? ''),
        /Annual enterprise refunds are available within 30 days\./
      );

      summary = {
        ok: true,
        host: 'quarkus-langchain4j',
        tools: toolNames,
        objectId: hit.objectId,
        receiptId,
        verified: true,
        missingConfigFailedClosed: true,
        relativeConfigFailedClosed: true,
        tamperedHashFailedClosed: true,
        tamperedStateRootFailedClosed: true,
        tamperedBytesFailedClosed: true,
        auditUnavailableFailedClosed: false,
        modelCalled: false,
      };
    } finally {
      session.close();
    }

    const blockerPath = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blockerPath, 'blocked\n');
    const blockedConfigPath = path.join(tmpRoot, 'knolo-mcp-blocked.json');
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(
        { ...config, auditDir: path.join(blockerPath, 'audit') },
        null,
        2
      )}\n`
    );

    const blockedSession = startStdioSession(blockedConfigPath);
    try {
      blockedSession.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'quarkus-langchain4j-blocked', version: '0.0.0' },
        },
      });
      await blockedSession.waitForId(1);
      blockedSession.send({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      });
      blockedSession.send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'enterprise refunds', limit: 2 },
        },
      });
      const blockedText = extractToolText(await blockedSession.waitForId(2));
      assert.match(blockedText, /AUDIT_UNAVAILABLE/);
      assert.ok(!blockedText.includes('Annual enterprise refunds'));
      summary.auditUnavailableFailedClosed = true;
    } finally {
      blockedSession.close();
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
