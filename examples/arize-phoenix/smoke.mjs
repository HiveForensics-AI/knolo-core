// Offline smoke test for Arize Phoenix OpenInference + Knolo MCP integration.
// Usage: node examples/arize-phoenix/smoke.mjs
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
  buildPhoenixRetrieverSpan,
  RECEIPT_DISCLAIMER,
} from './span-mapper.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');

const EXPECTED_PACKAGE = '@knolo/mcp@0.2.7';
const EXPECTED_CONFIG_PLACEHOLDER = '/absolute/knolo-mcp.json';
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

test('arize-phoenix mcp-config.json pins @knolo/mcp@0.2.7 and OpenInference attributes without secrets', async () => {
  const cfg = await readJsonFatal(path.join(here, 'mcp-config.json'));
  assert.ok(isPlainRecordSafe(cfg));
  const knolo = ownGet(ownGet(cfg, 'mcpServers'), 'knolo');
  assert.ok(isPlainRecordSafe(knolo));
  assert.equal(ownGet(knolo, 'command'), 'npx');
  assert.deepEqual(ownGet(knolo, 'args'), [
    '-y',
    EXPECTED_PACKAGE,
    '--config',
    EXPECTED_CONFIG_PLACEHOLDER,
  ]);
  const phoenix = ownGet(cfg, 'phoenix');
  assert.equal(ownGet(phoenix, 'spanKind'), 'RETRIEVER');
  assert.equal(ownGet(phoenix, 'apiKey'), undefined);
});

test('buildPhoenixRetrieverSpan rejects exotics, inherited props, sparse arrays, -0, __proto__, and throwing proxies', () => {
  const validPayload = {
    hits: [
      {
        imageId: 'glama-demo',
        objectId: 'sha256-abc',
        stateRoot: `sha256-${'a'.repeat(64)}`,
        excerpt: 'Annual enterprise refunds',
        score: 0.9,
      },
    ],
    receipts: [
      {
        imageId: 'glama-demo',
        receiptId: `qr_${'1'.repeat(24)}`,
        stateRoot: `sha256-${'a'.repeat(64)}`,
      },
    ],
  };

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const bad of [null, new Date(), revoked.proxy, new Map()]) {
    assert.throws(() => buildPhoenixRetrieverSpan(bad), TypeError);
    assert.throws(
      () => buildPhoenixRetrieverSpan(validPayload, bad),
      TypeError
    );
  }

  assert.throws(
    () => buildPhoenixRetrieverSpan(Object.create(validPayload)),
    TypeError
  );
  assert.throws(
    () =>
      buildPhoenixRetrieverSpan(
        validPayload,
        Object.create({ maxDocuments: 1 })
      ),
    TypeError
  );

  const sparseHits = [];
  sparseHits[1] = validPayload.hits[0];
  assert.throws(
    () =>
      buildPhoenixRetrieverSpan({
        hits: sparseHits,
        receipts: validPayload.receipts,
      }),
    TypeError
  );
  const throwingLenProxy = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') throw new Error('boom-len');
      return Reflect.get(target, prop);
    },
  });
  assert.throws(
    () =>
      buildPhoenixRetrieverSpan({
        hits: throwingLenProxy,
        receipts: validPayload.receipts,
      }),
    TypeError
  );

  assert.throws(
    () => buildPhoenixRetrieverSpan(validPayload, { maxDocuments: -0 }),
    TypeError
  );
  assert.throws(
    () =>
      buildPhoenixRetrieverSpan({
        hits: [{ ...validPayload.hits[0], score: -0 }],
        receipts: validPayload.receipts,
      }),
    TypeError
  );

  const withProto = JSON.parse(
    `{"__proto__":{"polluted":true},"hits":[],"receipts":[{"receiptId":"qr_${'1'.repeat(24)}","stateRoot":"sha256-${'a'.repeat(64)}"}]}`
  );
  assert.throws(() => buildPhoenixRetrieverSpan(withProto), TypeError);

  const nullProtoPayload = Object.assign(Object.create(null), validPayload);
  const span = buildPhoenixRetrieverSpan(nullProtoPayload, {
    query: 'enterprise refunds',
    maxDocuments: 5,
  });
  assert.equal(span.attributes['openinference.span.kind'], 'RETRIEVER');
  assert.equal(span.attributes['knolo.receipt_disclaimer'], RECEIPT_DISCLAIMER);
});

test('arize-phoenix offline MCP smoke fails closed on missing, relative, and tampered inputs', async () => {
  await runFailClosedChecks('arize-phoenix', 'knolo-phoenix-fail-');
});

test('arize-phoenix offline MCP stdio session maps live search output to OpenInference RETRIEVER span and enforces auditDir', async () => {
  const pins = await readJsonFatal(path.join(demoDir, 'pins.json'));
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-phoenix-live-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'arize-phoenix',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['arize-phoenix'],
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
          clientInfo: { name: 'arize-phoenix-smoke', version: '0.0.0' },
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

      const span = buildPhoenixRetrieverSpan(searchBody, {
        query: 'enterprise refunds',
      });
      assert.equal(span.attributes['openinference.span.kind'], 'RETRIEVER');
      assert.equal(span.attributes['knolo.receipt_id'], receiptId);
      assert.equal(span.attributes['knolo.state_root'], pins.stateRoot);
      assert.equal(span.attributes['retrieval.documents'].length, 1);
      assert.equal(
        span.attributes['retrieval.documents'][0]['document.id'],
        hit.objectId
      );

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
        host: 'arize-phoenix',
        tools: toolNames,
        spanKind: span.attributes['openinference.span.kind'],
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
          clientInfo: { name: 'arize-phoenix-blocked', version: '0.0.0' },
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
