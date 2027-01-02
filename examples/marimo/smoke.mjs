// Offline stdio smoke test for examples/marimo/.
// Parses examples/marimo/marimo.toml, mounts two pinned V5 Knowledge Images
// over @knolo/mcp stdio, exercises initialize, tools/list, knolo_status,
// knolo_verify, knolo_search, knolo_get, per-pack qr_ receipts matching hits
// across both packs, offline knolo receipt export/verify/cite
// (knolo-verified-answer-v1), and fail-closed guards (missing config, tampered
// pin, unwritable auditDir) without calling marimo, npx, a model, or network.
// Usage: node examples/marimo/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
  createKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const glamaDir = path.join(repoRoot, 'examples/glama');

let unhandledRejections = 0;
process.on('unhandledRejection', () => {
  unhandledRejections += 1;
});

const ALLOW_READER_POLICY = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
  ],
};

function stripTomlComment(line) {
  let inQuotes = false;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inQuotes && ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseTomlValue(rawValue) {
  const trimmed = rawValue.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return JSON.parse(trimmed);
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    const items = [];
    let token = '';
    let inQuotes = false;
    let escaped = false;
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (escaped) {
        token += ch;
        escaped = false;
        continue;
      }
      if (inQuotes && ch === '\\') {
        token += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inQuotes = !inQuotes;
        token += ch;
        continue;
      }
      if (!inQuotes && ch === ',') {
        const piece = token.trim();
        if (piece) items.push(parseTomlValue(piece));
        token = '';
        continue;
      }
      token += ch;
    }
    const tail = token.trim();
    if (tail) items.push(parseTomlValue(tail));
    return items;
  }
  throw new Error(`Unsupported TOML value: ${trimmed}`);
}

function parseMarimoToml(source) {
  const root = Object.create(null);
  let target = root;
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const clean = stripTomlComment(lines[i]).trim();
    if (!clean) continue;
    if (clean.startsWith('[') && clean.endsWith(']')) {
      const header = clean.slice(1, -1).trim();
      if (!header || header.startsWith('[')) {
        throw new Error(`Invalid TOML table header on line ${i + 1}`);
      }
      const segments = header.split('.').map((seg) => seg.trim());
      if (segments.some((seg) => !/^[A-Za-z0-9_-]+$/.test(seg))) {
        throw new Error(`Invalid TOML table key on line ${i + 1}`);
      }
      let cursor = root;
      for (const seg of segments) {
        if (!Object.prototype.hasOwnProperty.call(cursor, seg)) {
          cursor[seg] = Object.create(null);
        }
        cursor = cursor[seg];
      }
      target = cursor;
      continue;
    }
    const eq = clean.indexOf('=');
    if (eq < 1) {
      throw new Error(`Invalid TOML assignment on line ${i + 1}`);
    }
    const key = clean.slice(0, eq).trim();
    let rawVal = clean.slice(eq + 1).trim();
    if (rawVal.startsWith('[') && !rawVal.endsWith(']')) {
      while (i + 1 < lines.length && !rawVal.endsWith(']')) {
        i += 1;
        rawVal += ` ${stripTomlComment(lines[i]).trim()}`;
      }
    }
    target[key] = parseTomlValue(rawVal);
  }
  return root;
}

function startStdioMcp(configPath) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  const queue = [];
  const waiters = [];
  const closedPromise = new Promise((resolve) => {
    child.once('close', () => resolve());
  });

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      const msg = JSON.parse(trimmed);
      if (waiters.length > 0) {
        const idx = waiters.findIndex((w) => w.id === msg.id);
        if (idx >= 0) {
          const [waiter] = waiters.splice(idx, 1);
          clearTimeout(waiter.timer);
          waiter.resolve(msg);
          continue;
        }
      }
      queue.push(msg);
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });
  child.on('exit', (code, signal) => {
    for (const w of waiters.splice(0, waiters.length)) {
      clearTimeout(w.timer);
      w.reject(
        new Error(
          `MCP server exited early (code=${code}, signal=${signal}). stderr=${stderrBuf}`
        )
      );
    }
  });

  function request(id, method, params) {
    return new Promise((resolve, reject) => {
      const existing = queue.findIndex((m) => m.id === id);
      if (existing >= 0) {
        resolve(queue.splice(existing, 1)[0]);
        return;
      }
      const timer = setTimeout(() => {
        const pos = waiters.findIndex((w) => w.id === id);
        if (pos >= 0) waiters.splice(pos, 1);
        reject(
          new Error(
            `Timed out waiting for MCP response ${id} (${method}). stderr=${stderrBuf}`
          )
        );
      }, 45_000);
      waiters.push({ id, resolve, reject, timer });
      const payload = { jsonrpc: '2.0', id, method };
      if (params !== undefined) payload.params = params;
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  }

  function notify(method, params) {
    const payload = { jsonrpc: '2.0', method };
    if (params !== undefined) payload.params = params;
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  async function close() {
    for (const w of waiters.splice(0, waiters.length)) {
      clearTimeout(w.timer);
    }
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    try {
      child.kill();
    } catch {
      /* already exited */
    }
    await Promise.race([
      closedPromise,
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }

  return { child, request, notify, close };
}

function parseToolPayload(toolResult) {
  assert.notEqual(
    toolResult?.isError,
    true,
    `Tool returned unexpected error: ${JSON.stringify(toolResult)}`
  );
  if (toolResult?.structuredContent) {
    return toolResult.structuredContent;
  }
  const textBlock = (toolResult?.content ?? []).find((c) => c.type === 'text');
  assert.ok(textBlock?.text, 'expected structuredContent or JSON text block');
  return JSON.parse(textBlock.text);
}

test('marimo.toml pins @knolo/mcp@0.2.7 over stdio with an absolute config path', async () => {
  const rawToml = await readFile(path.join(here, 'marimo.toml'), 'utf8');
  const parsed = parseMarimoToml(rawToml);
  const server = parsed?.mcp?.mcpServers?.knolo;
  assert.ok(server, 'marimo.toml must define [mcp.mcpServers.knolo]');
  assert.equal(server.command, 'npx', 'marimo.toml must launch npx');
  assert.equal(
    server.url,
    undefined,
    'Knolo MCP speaks stdio only and must not configure a remote url'
  );
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.7'),
    'marimo.toml must pin @knolo/mcp@0.2.7'
  );
  const configFlag = server.args.indexOf('--config');
  const configArg = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof configArg === 'string' &&
      path.posix.isAbsolute(configArg),
    'marimo.toml --config path must be absolute'
  );

  // Confirm parser fails closed on invalid TOML syntax.
  assert.throws(() => parseMarimoToml('not-a-valid-line'));
});

test('marimo stdio MCP mounts two pinned V5 packs, matches per-pack receipts to hits, verifies, and cites offline', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-marimo-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const notebookImage = createKnowledgeImageV5({
      policy: ALLOW_READER_POLICY,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Data retention policy requires a signed notebook audit receipt within 30 days.'
          ),
          meta: { namespace: 'notebooks', source: 'retention-policy.md' },
        },
      ],
    });
    const notebookPackPath = path.join(tmpRoot, 'notebook-policy.v5');
    const notebookPackSha = createHash('sha256')
      .update(notebookImage.bytes)
      .digest('hex');
    const notebookPolicyPath = path.join(tmpRoot, 'notebook-policy.json');
    await writeFile(notebookPackPath, notebookImage.bytes);
    await writeFile(
      notebookPolicyPath,
      `${JSON.stringify(ALLOW_READER_POLICY, null, 2)}\n`
    );

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'marimo',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['marimo'],
          principal: 'mcp:reader',
        },
        {
          id: 'notebook-policy',
          path: notebookPackPath,
          sha256: notebookPackSha,
          stateRoot: notebookImage.stateRoot,
          policyPath: notebookPolicyPath,
          agents: ['marimo'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const client = startStdioMcp(configPath);
    try {
      const init = await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'marimo-smoke', version: '0.1.0' },
      });
      assert.equal(init.result?.serverInfo?.name, 'knolo');
      client.notify('notifications/initialized');

      const listed = await client.request(2, 'tools/list', {});
      const toolNames = (listed.result?.tools ?? []).map((t) => t.name).sort();
      for (const expected of [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]) {
        assert.ok(
          toolNames.includes(expected),
          `tools/list missing ${expected}`
        );
      }

      const statusRes = await client.request(3, 'tools/call', {
        name: 'knolo_status',
        arguments: {},
      });
      const statusBody = parseToolPayload(statusRes.result);
      const mounts = Array.isArray(statusBody.mounts)
        ? statusBody.mounts
        : Array.isArray(statusBody)
          ? statusBody
          : [];
      assert.equal(mounts.length, 2);

      const verifyRes = await client.request(4, 'tools/call', {
        name: 'knolo_verify',
        arguments: {},
      });
      const verifyBody = parseToolPayload(verifyRes.result);
      const verifications = Array.isArray(verifyBody.results)
        ? verifyBody.results
        : [];
      assert.equal(verifications.length, 2);
      for (const item of verifications) {
        assert.equal(item.valid, true);
      }

      // Multi-pack query returning hits from both glama-demo and notebook-policy.
      const searchRes = await client.request(5, 'tools/call', {
        name: 'knolo_search',
        arguments: { query: 'receipt', limit: 6 },
      });
      const searchBody = parseToolPayload(searchRes.result);
      assert.ok(
        Array.isArray(searchBody.hits) && searchBody.hits.length >= 2,
        'knolo_search must return hits across mounted packs'
      );
      assert.ok(
        Array.isArray(searchBody.receipts) && searchBody.receipts.length === 2,
        'knolo_search must emit one per-pack receipt per mounted pack'
      );

      const receiptByImage = new Map(
        searchBody.receipts.map((entry) => [entry.imageId, entry])
      );
      assert.equal(receiptByImage.size, 2);
      assert.notEqual(
        receiptByImage.get('glama-demo')?.receiptId,
        receiptByImage.get('notebook-policy')?.receiptId,
        'each mounted pack must emit its own distinct qr_ receipt'
      );

      const hitImages = new Set();
      for (const hit of searchBody.hits) {
        hitImages.add(hit.imageId);
        assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
        const packReceipt = receiptByImage.get(hit.imageId);
        assert.ok(packReceipt, `missing receipt entry for ${hit.imageId}`);
        assert.equal(hit.receiptId, packReceipt.receiptId);
        assert.equal(hit.stateRoot, packReceipt.stateRoot);
        assert.equal(hit.planRoot, packReceipt.planRoot);
        assert.equal(hit.resultRoot, packReceipt.resultRoot);
      }
      assert.ok(hitImages.has('glama-demo'), 'expected hit from glama-demo');
      assert.ok(
        hitImages.has('notebook-policy'),
        'expected hit from notebook-policy'
      );

      const notebookHit = searchBody.hits.find(
        (hit) => hit.imageId === 'notebook-policy'
      );
      assert.ok(notebookHit, 'expected hit from notebook-policy');
      assert.match(notebookHit.excerpt, /Data retention policy/);

      const getRes = await client.request(6, 'tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: notebookHit.imageId,
          objectId: notebookHit.objectId,
          stateRoot: notebookHit.stateRoot,
        },
      });
      const getBody = parseToolPayload(getRes.result);
      assert.equal(getBody.stateRoot, notebookImage.stateRoot);
      assert.match(getBody.content, /signed notebook audit receipt/);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.equal(auditFiles.length, 2);
      const writtenReceipt = JSON.parse(
        await readFile(
          path.join(auditDir, `${notebookHit.receiptId}.json`),
          'utf8'
        )
      );
      assert.equal(writtenReceipt.version, 'openclaw-knolo-query-v1');
      assert.equal(writtenReceipt.receiptId, notebookHit.receiptId);
      assert.equal(writtenReceipt.imageId, 'notebook-policy');
      assert.equal(writtenReceipt.stateRoot, notebookImage.stateRoot);
      assert.ok(writtenReceipt.hitCount >= 1);

      const bundlePath = path.join(tmpRoot, 'notebook-receipt-bundle.json');
      const exp = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'export',
          notebookHit.receiptId,
          '--config',
          configPath,
          '--out',
          bundlePath,
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(exp.status, 0, exp.stderr);

      const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
      const coreReport = verifyKnoloReceiptBundleV1(
        bundle,
        notebookImage.bytes
      );
      assert.equal(coreReport.ok, true);
      assert.equal(coreReport.receiptId, notebookHit.receiptId);
      assert.equal(coreReport.stateRoot, notebookImage.stateRoot);

      const ver = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'verify', bundlePath, '--pack', notebookPackPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(ver.status, 0, ver.stderr);

      const cite = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'cite', bundlePath, '--pack', notebookPackPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(cite.status, 0, cite.stderr);
      const cited = JSON.parse(cite.stdout);
      assert.equal(cited.version, 'knolo-verified-answer-v1');
      assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
      assert.equal(cited.pack.byteSha256, notebookPackSha);
      assert.equal(cited.pack.stateRoot, notebookImage.stateRoot);

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'marimo',
            modelCalled: false,
            tools: toolNames,
            receiptsWritten: auditFiles.length,
            citedVersion: cited.version,
          },
          null,
          2
        )
      );
    } finally {
      await client.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
  assert.equal(unhandledRejections, 0);
});

test('marimo stdio MCP fails closed on missing config, tampered pin, and unwritable auditDir', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-marimo-neg-'));
  try {
    // 1. Missing config exits non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    // 2. Tampered sha256 pin exits non-zero before serving.
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const badPinPath = path.join(tmpRoot, 'bad-pin.json');
    await writeFile(
      badPinPath,
      `${JSON.stringify(
        {
          agentId: 'marimo',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: 'f'.repeat(64),
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['marimo'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const tampered = spawnSync(
      process.execPath,
      [mcpBin, '--config', badPinPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(tampered.status, 0, 'tampered sha256 pin must fail closed');

    // 3. Unwritable auditDir fails closed with AUDIT_UNAVAILABLE and returns no hits.
    const blocker = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked', 'utf8');
    const blockedConfigPath = path.join(tmpRoot, 'blocked-audit.json');
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(
        {
          agentId: 'marimo',
          auditDir: path.join(blocker, 'audit'),
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: glamaPins.sha256,
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['marimo'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const client = startStdioMcp(blockedConfigPath);
    try {
      await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'marimo-neg', version: '0.1.0' },
      });
      client.notify('notifications/initialized');
      const searchRes = await client.request(2, 'tools/call', {
        name: 'knolo_search',
        arguments: { query: 'receipt', limit: 2 },
      });
      assert.equal(searchRes.result?.isError, true);
      const text = (searchRes.result?.content ?? [])
        .map((c) => c.text ?? '')
        .join(' ');
      assert.match(text, /AUDIT_UNAVAILABLE/);
    } finally {
      await client.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
  assert.equal(unhandledRejections, 0);
});
