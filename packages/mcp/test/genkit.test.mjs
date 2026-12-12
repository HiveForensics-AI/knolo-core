import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createKnowledgeImageV5 } from '@knolo/core';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const exampleDir = path.join(repoRoot, 'examples/genkit');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const readOnlyTools = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseToolPayload(response) {
  assert.ok(
    !response.error,
    `JSON-RPC error: ${JSON.stringify(response.error)}`
  );
  const result = response.result ?? {};
  const structured = result.structuredContent;
  if (
    structured &&
    typeof structured === 'object' &&
    !Array.isArray(structured)
  ) {
    return { isError: Boolean(result.isError), payload: structured };
  }
  const text = (result.content ?? [])
    .map((entry) => entry.text ?? '')
    .join('\n')
    .trim();
  let parsed = { text };
  if (text.startsWith('{')) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { text };
    }
  }
  return { isError: Boolean(result.isError), payload: parsed, rawText: text };
}

async function startMcpSession(configPath) {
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
      if (trimmed.startsWith('{')) {
        messages.push(JSON.parse(trimmed));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  let nextId = 1;
  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };
  let exited = false;
  let exitDetail = '';
  child.once('exit', (code, signal) => {
    exited = true;
    exitDetail = `code=${code} signal=${signal}`;
  });
  const request = (method, params = {}, timeoutMs = 20000) => {
    const id = nextId++;
    send({ jsonrpc: '2.0', id, method, params });
    const started = Date.now();
    return new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (exited) {
          clearInterval(timer);
          reject(
            new Error(
              `MCP server exited before responding to id=${id} (${method}): ${exitDetail}. stderr=${stderrBuf}`
            )
          );
          return;
        }
        if (Date.now() - started > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for MCP response id=${id} (${method}). stderr=${stderrBuf}`
            )
          );
        }
      }, 20);
    });
  };
  const close = async () => {
    try {
      child.stdin.end();
    } catch {
      // ignore
    }
    child.kill();
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 1000);
      child.once('exit', () => {
        clearTimeout(t);
        resolve();
      });
    });
  };

  const init = await request('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'genkit-contract-test', version: '0.0.0' },
  });
  assert.equal(init.result?.serverInfo?.name, 'knolo');
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return { request, close };
}

test('the Firebase Genkit example pins @knolo/mcp stdio config and docs', async () => {
  const mcpPkg = JSON.parse(
    await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const hostCfg = JSON.parse(
    await readFile(path.join(exampleDir, 'mcp-host.json'), 'utf8')
  );
  const server = hostCfg?.mcpServers?.knolo;
  assert.ok(server, 'mcp-host.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx');
  assert.deepEqual(server.args, [
    '-y',
    `@knolo/mcp@${mcpPkg.version}`,
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
  assert.equal(path.posix.isAbsolute(server.args[3]), true);
  assert.equal(hostCfg.rawToolResponses, true);
  const encoded = JSON.stringify(hostCfg);
  assert.equal(encoded.includes('http'), false);
  assert.equal(encoded.includes('url'), false);
  assert.equal(encoded.includes('port'), false);

  const examplePkg = JSON.parse(
    await readFile(path.join(exampleDir, 'package.json'), 'utf8')
  );
  assert.equal(examplePkg.license, 'Apache-2.0');
  assert.ok(examplePkg.dependencies?.genkit);
  assert.ok(examplePkg.dependencies?.['@genkit-ai/mcp']);
  assert.ok(examplePkg.scripts?.typecheck);
  assert.ok(examplePkg.scripts?.test);
  assert.equal(
    existsSync(path.join(exampleDir, 'package-lock.json')),
    true,
    'examples/genkit/package-lock.json must be committed for npm ci'
  );

  const integrationDoc = await readFile(
    path.join(repoRoot, 'docs/integrations/genkit.md'),
    'utf8'
  );
  const escapedVersion = mcpPkg.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(integrationDoc, new RegExp(`@knolo/mcp@${escapedVersion}`));
  assert.match(integrationDoc, /A receipt is an integrity check/);
  assert.match(integrationDoc, /knolo receipt verify/);
  assert.match(integrationDoc, /knolo receipt cite/);

  const docsIndex = await readFile(
    path.join(repoRoot, 'docs/README.md'),
    'utf8'
  );
  assert.match(docsIndex, /integrations\/genkit\.md/);

  const exampleReadme = await readFile(
    path.join(exampleDir, 'README.md'),
    'utf8'
  );
  assert.match(exampleReadme, /npm ci --ignore-scripts --no-audit --no-fund/);
  assert.match(exampleReadme, /A receipt is an integrity check/);
});

test('the Firebase Genkit stdio contract verifies receipts and fails closed', async () => {
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-genkit-mcp-'));
  try {
    const encoder = new TextEncoder();
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const allowPolicy = {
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
    const denyPolicy = { version: 1, default: 'deny', rules: [] };

    const refundImage = createKnowledgeImageV5({
      policy: allowPolicy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Annual enterprise refunds are available within 30 days of invoice issue.'
          ),
          meta: { namespace: 'billing' },
        },
      ],
    });
    const securityImage = createKnowledgeImageV5({
      policy: allowPolicy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Hardware security keys rotate every 90 days under incident policy.'
          ),
          meta: { namespace: 'security' },
        },
      ],
    });
    const restrictedImage = createKnowledgeImageV5({
      policy: denyPolicy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Executive compensation bands are restricted to payroll administrators.'
          ),
          meta: { namespace: 'hr' },
        },
      ],
    });

    const refundPath = path.join(tmpRoot, 'refund.v5');
    const securityPath = path.join(tmpRoot, 'security.v5');
    const restrictedPath = path.join(tmpRoot, 'restricted.v5');
    const allowPolicyPath = path.join(tmpRoot, 'allow.policy.json');
    const denyPolicyPath = path.join(tmpRoot, 'deny.policy.json');
    await writeFile(refundPath, refundImage.bytes);
    await writeFile(securityPath, securityImage.bytes);
    await writeFile(restrictedPath, restrictedImage.bytes);
    await writeFile(
      allowPolicyPath,
      `${JSON.stringify(allowPolicy, null, 2)}\n`
    );
    await writeFile(denyPolicyPath, `${JSON.stringify(denyPolicy, null, 2)}\n`);

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'genkit-host',
      auditDir,
      mounts: [
        {
          id: 'refund-policy',
          path: refundPath,
          sha256: sha256Hex(refundImage.bytes),
          stateRoot: refundImage.stateRoot,
          policyPath: allowPolicyPath,
          agents: ['genkit-host'],
          principal: 'mcp:reader',
        },
        {
          id: 'security-runbook',
          path: securityPath,
          sha256: sha256Hex(securityImage.bytes),
          stateRoot: securityImage.stateRoot,
          policyPath: allowPolicyPath,
          agents: ['genkit-host'],
          principal: 'mcp:reader',
        },
        {
          id: 'restricted-hr',
          path: restrictedPath,
          sha256: sha256Hex(restrictedImage.bytes),
          stateRoot: restrictedImage.stateRoot,
          policyPath: denyPolicyPath,
          agents: ['genkit-host'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // 1. Missing config fails closed before serving.
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'does-not-exist.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0);

    // 2. Bad pin fails closed before serving.
    const badPinPath = path.join(tmpRoot, 'bad-pin.json');
    const badPinCfg = structuredClone(config);
    badPinCfg.mounts[0].sha256 = '0'.repeat(64);
    await writeFile(badPinPath, `${JSON.stringify(badPinCfg, null, 2)}\n`);
    const badPin = spawnSync(
      process.execPath,
      [mcpBin, '--config', badPinPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(badPin.status, 0);

    // 3. Drive live stdio MCP over multiple pinned packs.
    const session = await startMcpSession(configPath);
    try {
      const listed = await session.request('tools/list');
      const names = (listed.result?.tools ?? []).map((t) => t.name).sort();
      assert.deepEqual(names, readOnlyTools);

      const status = parseToolPayload(
        await session.request('tools/call', {
          name: 'knolo_status',
          arguments: {},
        })
      );
      assert.equal(status.isError, false);
      assert.equal(status.payload.mounts.length, 3);

      // Allowed pack: search -> get -> receipt export --redact -> verify -> cite.
      const search = parseToolPayload(
        await session.request('tools/call', {
          name: 'knolo_search',
          arguments: {
            query: 'enterprise refunds',
            imageIds: ['refund-policy'],
            limit: 3,
          },
        })
      );
      assert.equal(search.isError, false);
      assert.equal(search.payload.hits.length, 1);
      const hit = search.payload.hits[0];
      const receiptId = search.payload.receipts[0]?.receiptId;
      assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

      const readBack = parseToolPayload(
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
      assert.equal(readBack.isError, false);
      assert.equal(readBack.payload.content, hit.excerpt);

      const bundlePath = path.join(tmpRoot, 'refund.bundle.json');
      await execFileAsync(process.execPath, [
        cliBin,
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--redact',
        '--out',
        bundlePath,
      ]);
      const { stdout: verifyOut } = await execFileAsync(process.execPath, [
        cliBin,
        'receipt',
        'verify',
        bundlePath,
        '--pack',
        refundPath,
      ]);
      const verified = JSON.parse(verifyOut);
      assert.equal(verified.ok, true);
      assert.equal(verified.redactedCaller, true);
      assert.equal(verified.decision, 'allow');
      assert.equal(verified.integrity, 'record-and-replay');
      assert.equal(verified.byteSha256, sha256Hex(refundImage.bytes));
      assert.equal(verified.stateRoot, refundImage.stateRoot);

      const { stdout: citeOut } = await execFileAsync(process.execPath, [
        cliBin,
        'receipt',
        'cite',
        bundlePath,
        '--pack',
        refundPath,
      ]);
      const citation = JSON.parse(citeOut);
      const rawBundle = await readFile(bundlePath);
      assert.equal(citation.version, 'knolo-verified-answer-v1');
      assert.equal(citation.bundleSha256, `sha256-${sha256Hex(rawBundle)}`);
      assert.equal(citation.pack.byteSha256, verified.byteSha256);
      assert.equal(citation.pack.stateRoot, verified.stateRoot);

      // Cross-pack substitution must fail closed.
      await assert.rejects(
        execFileAsync(process.execPath, [
          cliBin,
          'receipt',
          'verify',
          bundlePath,
          '--pack',
          securityPath,
        ])
      );

      // 1-byte tampered pack must fail closed.
      const tamperedBytes = Buffer.from(refundImage.bytes);
      tamperedBytes[tamperedBytes.length - 1] ^= 0xff;
      const tamperedPath = path.join(tmpRoot, 'refund-tampered.v5');
      await writeFile(tamperedPath, tamperedBytes);
      await assert.rejects(
        execFileAsync(process.execPath, [
          cliBin,
          'receipt',
          'verify',
          bundlePath,
          '--pack',
          tamperedPath,
        ])
      );

      // Policy-denied mount fails closed with zero hits.
      const denied = parseToolPayload(
        await session.request('tools/call', {
          name: 'knolo_search',
          arguments: {
            query: 'executive compensation',
            imageIds: ['restricted-hr'],
            limit: 3,
          },
        })
      );
      assert.equal(denied.isError, true);
      assert.match(JSON.stringify(denied.payload), /POLICY_DENIED|denied/i);
    } finally {
      await session.close();
    }

    // 4. Unwritable auditDir fails closed with AUDIT_UNAVAILABLE.
    const blocker = path.join(tmpRoot, 'audit-blocker');
    await writeFile(blocker, 'not-a-directory');
    const blockedCfgPath = path.join(tmpRoot, 'blocked-audit.json');
    const blockedCfg = structuredClone(config);
    blockedCfg.auditDir = path.join(blocker, 'nested');
    await writeFile(blockedCfgPath, `${JSON.stringify(blockedCfg, null, 2)}\n`);
    const blockedSession = await startMcpSession(blockedCfgPath);
    try {
      const blocked = parseToolPayload(
        await blockedSession.request('tools/call', {
          name: 'knolo_search',
          arguments: {
            query: 'enterprise refunds',
            imageIds: ['refund-policy'],
            limit: 1,
          },
        })
      );
      assert.equal(blocked.isError, true);
      assert.match(JSON.stringify(blocked.payload), /AUDIT_UNAVAILABLE/);
    } finally {
      await blockedSession.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
