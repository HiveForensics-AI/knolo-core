// Offline smoke test for examples/braintrust/.
// Validates mcp-config.json and trace-adapter.mjs guards/scorer, then drives
// workspace @knolo/mcp over stdio against the pinned examples/glama image with
// tampered-digest and unwritable-auditDir fail-closed checks.
// Usage: node --test examples/braintrust/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BRAINTRUST_SDK_VERSION,
  buildBraintrustRetrievalSpan,
  INTEGRITY_DISCLAIMER,
  PUBLISHED_PACKAGE,
  scoreKnoloReceiptGrounding,
} from './trace-adapter.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function flipFirstHex(hex) {
  return `${hex[0] === '0' ? '1' : '0'}${hex.slice(1)}`;
}

function runCliSync(bin, args) {
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 90000,
  });
}

async function runStdioSession(bin, configPath, fn) {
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
      if (trimmed.startsWith('{')) {
        messages.push(JSON.parse(trimmed));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };
  const waitForId = (id, timeoutMs = 90000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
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

  try {
    return await fn({ send, waitForId });
  } finally {
    child.stdin.end();
    child.kill();
  }
}

test('braintrust mcp-config.json and trace-adapter.mjs enforce pinned @knolo/mcp@0.2.7 and strict guards', async () => {
  assert.equal(PUBLISHED_PACKAGE, '@knolo/mcp@0.2.7');
  assert.equal(BRAINTRUST_SDK_VERSION, '4.4.0');

  const example = JSON.parse(
    await readFile(path.join(here, 'mcp-config.json'), 'utf8')
  );
  const server = example?.mcpServers?.knolo;
  assert.ok(server);
  assert.equal(server.command, 'npx');
  assert.ok(
    safeIsArray(server.args) && server.args.includes('@knolo/mcp@0.2.7')
  );
  const flagIdx = server.args.indexOf('--config');
  assert.ok(
    flagIdx >= 0 &&
      typeof server.args[flagIdx + 1] === 'string' &&
      path.posix.isAbsolute(server.args[flagIdx + 1])
  );

  const validRoot = `sha256-${'a'.repeat(64)}`;
  const okSearch = {
    hits: [{ objectId: 'obj-1', stateRoot: validRoot, excerpt: 'Refunds.' }],
    receipts: [{ receiptId: `qr_${'c'.repeat(24)}`, stateRoot: validRoot }],
  };
  const okVerify = { results: [{ valid: true }] };

  const nullProtoOpts = Object.create(null);
  nullProtoOpts.limit = 2;
  const span = buildBraintrustRetrievalSpan(
    'enterprise refunds',
    okSearch,
    okVerify,
    nullProtoOpts
  );
  assert.equal(span.input.limit, 2);
  assert.equal(span.metadata.integrityNote, INTEGRITY_DISCLAIMER);
  assert.equal(scoreKnoloReceiptGrounding(span).score, 1);

  const unverifiedSpan = buildBraintrustRetrievalSpan(
    'enterprise refunds',
    okSearch,
    { results: [{ valid: false }] }
  );
  assert.equal(scoreKnoloReceiptGrounding(unverifiedSpan).score, 0);

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const strippedErr = new Error('boom');
  Object.setPrototypeOf(strippedErr, null);
  const tagged = Object.assign(Object.create(null), {
    [Symbol.toStringTag]: 'Error',
  });

  for (const bad of [
    null,
    [],
    new Date(),
    new Map(),
    strippedErr,
    tagged,
    Object.create(okSearch),
    revoked.proxy,
  ]) {
    assert.throws(
      () => buildBraintrustRetrievalSpan('q', bad, okVerify),
      TypeError
    );
    assert.throws(
      () => buildBraintrustRetrievalSpan('q', okSearch, bad),
      TypeError
    );
    assert.throws(
      () => buildBraintrustRetrievalSpan('q', okSearch, okVerify, bad),
      TypeError
    );
    assert.throws(() => scoreKnoloReceiptGrounding(bad), TypeError);
  }

  for (const badLimit of [-0, 0, -2, 1.5, Number.NaN, 1000]) {
    assert.throws(
      () =>
        buildBraintrustRetrievalSpan('q', okSearch, okVerify, {
          limit: badLimit,
        }),
      RangeError
    );
  }

  const sparse = [];
  sparse[2] = okSearch.hits[0];
  assert.throws(
    () =>
      buildBraintrustRetrievalSpan(
        'q',
        { hits: sparse, receipts: okSearch.receipts },
        okVerify
      ),
    TypeError
  );

  const throwingLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('boom-len');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      buildBraintrustRetrievalSpan(
        'q',
        { hits: throwingLen, receipts: okSearch.receipts },
        okVerify
      ),
    TypeError
  );
});

test('braintrust example mounts the pinned demo image over stdio, scores receipt integrity, and fails closed on tampering', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-braintrust-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const baseConfig = {
      agentId: 'braintrust',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['braintrust'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(baseConfig, null, 2)}\n`);

    assert.notEqual(
      runCliSync(bin, ['--config', path.join(tmpRoot, 'missing.json')]).status,
      0
    );
    assert.notEqual(
      runCliSync(bin, ['--config', 'relative/knolo-mcp.json']).status,
      0
    );

    const tamperedShaPath = path.join(tmpRoot, 'tampered-sha256.json');
    const tamperedSha = structuredClone(baseConfig);
    tamperedSha.mounts[0].sha256 = flipFirstHex(pins.sha256);
    await writeFile(
      tamperedShaPath,
      `${JSON.stringify(tamperedSha, null, 2)}\n`
    );
    const shaRes = runCliSync(bin, ['--config', tamperedShaPath]);
    assert.notEqual(shaRes.status, 0);
    assert.match(`${shaRes.stdout}\n${shaRes.stderr}`, /IMAGE_INVALID/);

    const tamperedRootPath = path.join(tmpRoot, 'tampered-stateroot.json');
    const tamperedRoot = structuredClone(baseConfig);
    tamperedRoot.mounts[0].stateRoot = `sha256-${flipFirstHex(
      pins.stateRoot.slice('sha256-'.length)
    )}`;
    await writeFile(
      tamperedRootPath,
      `${JSON.stringify(tamperedRoot, null, 2)}\n`
    );
    const rootRes = runCliSync(bin, ['--config', tamperedRootPath]);
    assert.notEqual(rootRes.status, 0);
    assert.match(`${rootRes.stdout}\n${rootRes.stderr}`, /IMAGE_INVALID/);

    const imageBytes = Buffer.from(
      await readFile(path.join(demoDir, 'demo.v5'))
    );
    imageBytes[imageBytes.length - 1] ^= 0x01;
    const tamperedImageFile = path.join(tmpRoot, 'tampered.v5');
    await writeFile(tamperedImageFile, imageBytes);
    const tamperedBytesPath = path.join(tmpRoot, 'tampered-bytes.json');
    const tamperedBytes = structuredClone(baseConfig);
    tamperedBytes.mounts[0].path = tamperedImageFile;
    await writeFile(
      tamperedBytesPath,
      `${JSON.stringify(tamperedBytes, null, 2)}\n`
    );
    const bytesRes = runCliSync(bin, ['--config', tamperedBytesPath]);
    assert.notEqual(bytesRes.status, 0);
    assert.match(`${bytesRes.stdout}\n${bytesRes.stderr}`, /IMAGE_INVALID/);

    await runStdioSession(bin, configPath, async ({ send, waitForId }) => {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'braintrust-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      assert.deepEqual(
        (listResp.result?.tools ?? []).map((t) => t.name).sort(),
        ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']
      );

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      assert.ok(!(await waitForId(3)).error);

      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            imageIds: ['glama-demo'],
            query: 'enterprise refunds',
            limit: 4,
          },
        },
      });
      const searchResp = await waitForId(4);
      assert.ok(!searchResp.error);
      const searchBody = JSON.parse(
        (searchResp.result?.content ?? []).map((i) => i.text ?? '').join('\n')
      );

      send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyResp = await waitForId(5);
      assert.ok(!verifyResp.error);
      const verifyBody = JSON.parse(
        (verifyResp.result?.content ?? []).map((i) => i.text ?? '').join('\n')
      );

      const span = buildBraintrustRetrievalSpan(
        'enterprise refunds',
        searchBody,
        verifyBody
      );
      const grade = scoreKnoloReceiptGrounding(span);
      assert.equal(grade.score, 1);
      assert.match(span.output.excerpt, /Annual enterprise refunds/);
      assert.match(span.output.receiptId, /^qr_[a-f0-9]{24}$/);
      assert.equal(span.output.stateRoot, pins.stateRoot);

      const auditFiles = await readdir(auditDir);
      assert.ok(auditFiles.includes(`${span.output.receiptId}.json`));
      const receiptDoc = JSON.parse(
        await readFile(
          path.join(auditDir, `${span.output.receiptId}.json`),
          'utf8'
        )
      );
      assert.equal(receiptDoc.version, 'openclaw-knolo-query-v1');

      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: 'glama-demo',
            objectId: span.output.objectId,
            stateRoot: span.output.stateRoot,
          },
        },
      });
      const getResp = await waitForId(6);
      assert.ok(!getResp.error);
      assert.match(
        (getResp.result?.content ?? []).map((i) => i.text ?? '').join('\n'),
        /Annual enterprise refunds/
      );
    });

    const blocker = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked');
    const blockedPath = path.join(tmpRoot, 'blocked-audit.json');
    const blocked = structuredClone(baseConfig);
    blocked.auditDir = path.join(blocker, 'audit');
    await writeFile(blockedPath, `${JSON.stringify(blocked, null, 2)}\n`);
    await runStdioSession(bin, blockedPath, async ({ send, waitForId }) => {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'braintrust-audit', version: '0.0.0' },
        },
      });
      await waitForId(1);
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'refunds', limit: 1 },
        },
      });
      const resp = await waitForId(2);
      assert.match(
        (resp.result?.content ?? []).map((i) => i.text ?? '').join('\n'),
        /AUDIT_UNAVAILABLE/
      );
    });
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
