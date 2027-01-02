// Offline stdio smoke test for examples/emacs-gptel/.
// Parses examples/emacs-gptel/init.el as Emacs Lisp s-expressions, mounts two
// pinned V5 Knowledge Images over @knolo/mcp stdio, exercises initialize,
// tools/list, knolo_status, knolo_verify, knolo_search, knolo_get, per-pack
// qr_ receipts matching hits across both packs, offline knolo receipt
// export/verify/cite (knolo-verified-answer-v1), and fail-closed guards
// (missing config, tampered pin, unwritable auditDir) without invoking Emacs,
// npx, a model, or the network.
// Usage: node examples/emacs-gptel/smoke.mjs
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

function tokenizeElisp(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === ';') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '(' || ch === ')' || ch === "'") {
      tokens.push({ type: ch, value: ch });
      i += 1;
      continue;
    }
    if (ch === '"') {
      let str = '';
      i += 1;
      let closed = false;
      while (i < source.length) {
        const cur = source[i];
        if (cur === '\\') {
          i += 1;
          if (i >= source.length) throw new Error('Unterminated string escape');
          const esc = source[i];
          str += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          i += 1;
          continue;
        }
        if (cur === '"') {
          closed = true;
          i += 1;
          break;
        }
        str += cur;
        i += 1;
      }
      if (!closed) throw new Error('Unterminated Elisp string literal');
      tokens.push({ type: 'string', value: str });
      continue;
    }
    let sym = '';
    while (i < source.length && !/[\s();"']/.test(source[i])) {
      sym += source[i];
      i += 1;
    }
    tokens.push({ type: sym === '.' ? 'dot' : 'symbol', value: sym });
  }
  return tokens;
}

function parseElisp(source) {
  const tokens = tokenizeElisp(source);
  let pos = 0;

  function readForm() {
    if (pos >= tokens.length) throw new Error('Unexpected EOF in Elisp');
    const tok = tokens[pos];
    if (tok.type === "'") {
      pos += 1;
      return [{ type: 'symbol', value: 'quote' }, readForm()];
    }
    if (tok.type === '(') {
      pos += 1;
      const items = [];
      while (pos < tokens.length && tokens[pos].type !== ')') {
        if (tokens[pos].type === 'dot') {
          if (items.length !== 1) {
            throw new Error('Malformed dotted pair in Elisp');
          }
          pos += 1;
          const cdr = readForm();
          if (pos >= tokens.length || tokens[pos].type !== ')') {
            throw new Error('Expected ) after dotted pair cdr');
          }
          pos += 1;
          return { cons: true, car: items[0], cdr };
        }
        items.push(readForm());
      }
      if (pos >= tokens.length || tokens[pos].type !== ')') {
        throw new Error('Unclosed ( in Elisp');
      }
      pos += 1;
      return items;
    }
    if (tok.type === ')' || tok.type === 'dot') {
      throw new Error(`Unexpected token ${tok.value} in Elisp`);
    }
    pos += 1;
    return tok;
  }

  const forms = [];
  while (pos < tokens.length) {
    forms.push(readForm());
  }
  return forms;
}

function isSym(node, name) {
  return Boolean(
    node &&
    !Array.isArray(node) &&
    node.type === 'symbol' &&
    node.value === name
  );
}

function plistToMap(plist) {
  assert.ok(
    Array.isArray(plist) && plist.length % 2 === 0,
    'expected even-length Elisp plist'
  );
  const map = new Map();
  for (let i = 0; i < plist.length; i += 2) {
    const key = plist[i];
    assert.ok(
      key && key.type === 'symbol' && key.value.startsWith(':'),
      `expected keyword in plist, got ${JSON.stringify(key)}`
    );
    map.set(key.value, plist[i + 1]);
  }
  return map;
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

test('init.el configures mcp-hub-servers with pinned @knolo/mcp@0.2.7 over stdio and wires gptel-integrations', async () => {
  const rawElisp = await readFile(path.join(here, 'init.el'), 'utf8');
  const forms = parseElisp(rawElisp);

  const gptelForm = forms.find(
    (f) =>
      Array.isArray(f) && isSym(f[0], 'use-package') && isSym(f[1], 'gptel')
  );
  assert.ok(gptelForm, 'init.el must configure (use-package gptel ...)');
  assert.ok(
    gptelForm.some(
      (n) =>
        Array.isArray(n) &&
        isSym(n[0], 'setq') &&
        isSym(n[1], 'gptel-use-tools') &&
        isSym(n[2], 't')
    ),
    'gptel config must enable gptel-use-tools'
  );
  assert.ok(
    gptelForm.some(
      (n) =>
        Array.isArray(n) &&
        isSym(n[0], 'require') &&
        Array.isArray(n[1]) &&
        isSym(n[1][0], 'quote') &&
        isSym(n[1][1], 'gptel-integrations')
    ),
    'gptel config must require gptel-integrations'
  );

  const mcpForm = forms.find(
    (f) => Array.isArray(f) && isSym(f[0], 'use-package') && isSym(f[1], 'mcp')
  );
  assert.ok(mcpForm, 'init.el must configure (use-package mcp ...)');
  assert.ok(
    mcpForm.some(
      (n) =>
        Array.isArray(n) &&
        isSym(n[0], 'require') &&
        Array.isArray(n[1]) &&
        isSym(n[1][0], 'quote') &&
        isSym(n[1][1], 'mcp-hub')
    ),
    'mcp config must require mcp-hub'
  );

  const customIdx = mcpForm.findIndex((n) => isSym(n, ':custom'));
  assert.ok(customIdx >= 0, 'mcp config must include :custom');
  const serversSetting = mcpForm[customIdx + 1];
  assert.ok(
    Array.isArray(serversSetting) &&
      isSym(serversSetting[0], 'mcp-hub-servers'),
    'mcp :custom must set mcp-hub-servers'
  );
  const quotedAlist = serversSetting[1];
  assert.ok(
    Array.isArray(quotedAlist) &&
      isSym(quotedAlist[0], 'quote') &&
      Array.isArray(quotedAlist[1]),
    'mcp-hub-servers must be a quoted alist'
  );
  const knoloEntry = quotedAlist[1].find(
    (entry) =>
      entry?.cons && entry.car?.type === 'string' && entry.car.value === 'knolo'
  );
  assert.ok(knoloEntry, 'mcp-hub-servers must define a "knolo" entry');

  const plist = plistToMap(knoloEntry.cdr);
  assert.equal(plist.get(':command')?.type, 'string');
  assert.equal(plist.get(':command')?.value, 'npx');
  assert.equal(
    plist.has(':url'),
    false,
    'Knolo MCP speaks stdio only and must not configure :url'
  );
  const argsNode = plist.get(':args');
  assert.ok(Array.isArray(argsNode), ':args must be a list of strings');
  const args = argsNode.map((item) => {
    assert.equal(item.type, 'string');
    return item.value;
  });
  assert.ok(
    args.includes('@knolo/mcp@0.2.7'),
    'init.el must pin @knolo/mcp@0.2.7'
  );
  const configFlag = args.indexOf('--config');
  const configArg = args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof configArg === 'string' &&
      path.posix.isAbsolute(configArg),
    'init.el --config path must be absolute'
  );

  // Confirm parser fails closed on malformed Elisp.
  assert.throws(() => parseElisp('(use-package mcp'));
});

test('emacs-gptel stdio MCP mounts two pinned V5 packs, matches per-pack receipts to hits, verifies, and cites offline', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-emacs-gptel-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const opsImage = createKnowledgeImageV5({
      policy: ALLOW_READER_POLICY,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Incident escalation policy requires a verified audit receipt before paging oncall.'
          ),
          meta: { namespace: 'runbooks', source: 'incident-policy.md' },
        },
      ],
    });
    const opsPackPath = path.join(tmpRoot, 'ops-policy.v5');
    const opsPackSha = createHash('sha256')
      .update(opsImage.bytes)
      .digest('hex');
    const opsPolicyPath = path.join(tmpRoot, 'ops-policy.json');
    await writeFile(opsPackPath, opsImage.bytes);
    await writeFile(
      opsPolicyPath,
      `${JSON.stringify(ALLOW_READER_POLICY, null, 2)}\n`
    );

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'emacs-gptel',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['emacs-gptel'],
          principal: 'mcp:reader',
        },
        {
          id: 'ops-policy',
          path: opsPackPath,
          sha256: opsPackSha,
          stateRoot: opsImage.stateRoot,
          policyPath: opsPolicyPath,
          agents: ['emacs-gptel'],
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
        clientInfo: { name: 'emacs-gptel-smoke', version: '0.1.0' },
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

      // Multi-pack query returning hits from both glama-demo and ops-policy.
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
        receiptByImage.get('ops-policy')?.receiptId,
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
      assert.ok(hitImages.has('ops-policy'), 'expected hit from ops-policy');

      const opsHit = searchBody.hits.find(
        (hit) => hit.imageId === 'ops-policy'
      );
      assert.ok(opsHit, 'expected hit from ops-policy');
      assert.match(opsHit.excerpt, /Incident escalation policy/);

      const getRes = await client.request(6, 'tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: opsHit.imageId,
          objectId: opsHit.objectId,
          stateRoot: opsHit.stateRoot,
        },
      });
      const getBody = parseToolPayload(getRes.result);
      assert.equal(getBody.stateRoot, opsImage.stateRoot);
      assert.match(getBody.content, /verified audit receipt/);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.equal(auditFiles.length, 2);
      const writtenReceipt = JSON.parse(
        await readFile(path.join(auditDir, `${opsHit.receiptId}.json`), 'utf8')
      );
      assert.equal(writtenReceipt.version, 'openclaw-knolo-query-v1');
      assert.equal(writtenReceipt.receiptId, opsHit.receiptId);
      assert.equal(writtenReceipt.imageId, 'ops-policy');
      assert.equal(writtenReceipt.stateRoot, opsImage.stateRoot);
      assert.ok(writtenReceipt.hitCount >= 1);

      const bundlePath = path.join(tmpRoot, 'ops-receipt-bundle.json');
      const exp = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'export',
          opsHit.receiptId,
          '--config',
          configPath,
          '--out',
          bundlePath,
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(exp.status, 0, exp.stderr);

      const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
      const coreReport = verifyKnoloReceiptBundleV1(bundle, opsImage.bytes);
      assert.equal(coreReport.ok, true);
      assert.equal(coreReport.receiptId, opsHit.receiptId);
      assert.equal(coreReport.stateRoot, opsImage.stateRoot);

      const ver = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'verify', bundlePath, '--pack', opsPackPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(ver.status, 0, ver.stderr);

      const cite = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'cite', bundlePath, '--pack', opsPackPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(cite.status, 0, cite.stderr);
      const cited = JSON.parse(cite.stdout);
      assert.equal(cited.version, 'knolo-verified-answer-v1');
      assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
      assert.equal(cited.pack.byteSha256, opsPackSha);
      assert.equal(cited.pack.stateRoot, opsImage.stateRoot);

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'emacs-gptel',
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

test('emacs-gptel stdio MCP fails closed on missing config, tampered pin, and unwritable auditDir', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-emacs-gptel-neg-')
  );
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
          agentId: 'emacs-gptel',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: 'f'.repeat(64),
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['emacs-gptel'],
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
          agentId: 'emacs-gptel',
          auditDir: path.join(blocker, 'audit'),
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: glamaPins.sha256,
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['emacs-gptel'],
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
        clientInfo: { name: 'emacs-gptel-neg', version: '0.1.0' },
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
