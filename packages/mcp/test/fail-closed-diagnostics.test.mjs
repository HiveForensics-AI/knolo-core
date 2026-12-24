import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloPluginError } from '@knolo/tools';
import { loadKnoloMcpConfigFile } from '../dist/config.js';

const binPath = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.url));
const cliModuleUrl = new URL('../dist/cli.js', import.meta.url).href;
const encoder = new TextEncoder();

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createSearchFixture(root, auditDir) {
  const policy = {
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
  const secretChunk = 'Annual enterprise refunds are available within 30 days.';
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(secretChunk),
        meta: { namespace: 'support' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support-policy',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
  return { config, secretChunk };
}

function runCli(args, { env = {}, stdinText = '' } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [binPath, ...args], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    if (stdinText) child.stdin.write(stdinText);
    child.stdin.end();
  });
}

function parseJsonRpcStdout(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  return trimmed.split('\n').map((line) => {
    const parsed = JSON.parse(line);
    assert.equal(parsed.jsonrpc, '2.0');
    return parsed;
  });
}

function waitForJsonRpc(readStdout, predicate, timeoutMs = 15_000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const lines = readStdout()
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line));
      const match = lines.find(predicate);
      if (match) {
        clearInterval(timer);
        resolve(match);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timed out waiting for JSON-RPC response'));
      }
    }, 20);
  });
}

test('missing, directory, and malformed knolo-mcp.json fail closed before serving tools with zero stdout', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-fail-closed-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const probePayload =
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'fail-closed-test', version: '0.0.0' },
      },
    }) +
    '\n' +
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) +
    '\n' +
    JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'knolo_search', arguments: { query: 'refunds' } },
    }) +
    '\n';

  const missingPath = path.join(root, 'missing-knolo-mcp.json');
  const missingFlag = await runCli(['--config', missingPath], {
    stdinText: probePayload,
  });
  assert.notEqual(missingFlag.code, 0);
  assert.equal(missingFlag.stdout, '');
  assert.match(missingFlag.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);

  const missingEnv = await runCli([], {
    env: { KNOLO_MCP_CONFIG: missingPath },
    stdinText: probePayload,
  });
  assert.notEqual(missingEnv.code, 0);
  assert.equal(missingEnv.stdout, '');
  assert.match(missingEnv.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);

  const dirConfigPath = path.join(root, 'dir-as-config');
  await mkdir(dirConfigPath);
  const dirResult = await runCli(['--config', dirConfigPath], {
    stdinText: probePayload,
  });
  assert.notEqual(dirResult.code, 0);
  assert.equal(dirResult.stdout, '');
  assert.match(dirResult.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);

  const badJsonPath = path.join(root, 'bad-json.json');
  await writeFile(badJsonPath, '{not-json');
  const badJson = await runCli(['--config', badJsonPath], {
    stdinText: probePayload,
  });
  assert.notEqual(badJson.code, 0);
  assert.equal(badJson.stdout, '');
  assert.match(badJson.stderr, /^knolo-mcp: IMAGE_INVALID: /);

  const missingAuditPath = path.join(root, 'missing-audit-dir.json');
  await writeFile(
    missingAuditPath,
    JSON.stringify({ agentId: 'mcp', mounts: [] })
  );
  const invalidSchema = await runCli(['--config', missingAuditPath], {
    stdinText: probePayload,
  });
  assert.notEqual(invalidSchema.code, 0);
  assert.equal(invalidSchema.stdout, '');
  assert.match(invalidSchema.stderr, /^knolo-mcp: IMAGE_INVALID: /);
});

test('loadKnoloMcpConfigFile and reportKnoloMcpFailure handle non-string, directory, and mutated error shapes cleanly', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-cli-diag-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(
    () => loadKnoloMcpConfigFile(null),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const dirPath = path.join(root, 'config-dir');
  await mkdir(dirPath);
  await assert.rejects(
    () => loadKnoloMcpConfigFile(dirPath),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_UNAVAILABLE' &&
      /directory/.test(err.message)
  );

  const script = `
    import { KnoloPluginError } from '@knolo/tools';
    import { reportKnoloMcpFailure } from ${JSON.stringify(cliModuleUrl)};
    const err = new KnoloPluginError('IMAGE_INVALID', '');
    err.code = '   ';
    reportKnoloMcpFailure(err);
  `;
  const mutated = await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--input-type=module', '-e', script],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c) => {
      stdout += c;
    });
    child.stderr.on('data', (c) => {
      stderr += c;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  assert.equal(mutated.code, 1);
  assert.equal(mutated.stdout, '');
  assert.equal(mutated.stderr.trim(), 'knolo-mcp: unknown error');
});

test('unwritable auditDir over stdio returns AUDIT_UNAVAILABLE on knolo_search without leaking chunk text or non-JSON-RPC stdout', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-audit-stdio-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const blocker = path.join(root, 'not-a-directory');
  await writeFile(blocker, 'blocked');
  const { config, secretChunk } = await createSearchFixture(
    root,
    path.join(blocker, 'audit')
  );
  const configPath = path.join(root, 'knolo-mcp.json');
  await writeFile(configPath, `${JSON.stringify(config)}\n`);

  const requests = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'audit-stdio-check', version: '0.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      },
    },
  ];
  const stdinText = requests.map((m) => JSON.stringify(m)).join('\n') + '\n';

  for (const invocation of [
    { args: ['--config', configPath], env: {} },
    { args: [], env: { KNOLO_MCP_CONFIG: configPath } },
  ]) {
    const child = spawn(process.execPath, [binPath, ...invocation.args], {
      env: { ...process.env, ...invocation.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const closed = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => resolve(code));
    });
    try {
      child.stdin.write(stdinText);
      await waitForJsonRpc(
        () => stdout,
        (m) => m.id === 3
      );
    } finally {
      child.stdin.end();
    }
    const code = await closed;
    assert.equal(code, 0, stderr);
    assert.match(stderr, /knolo-mcp: serving stdio/);
    assert.doesNotMatch(stdout, /knolo-mcp: serving stdio/);

    const frames = parseJsonRpcStdout(stdout);
    const listReply = frames.find((m) => m.id === 2);
    assert.ok(listReply?.result?.tools);
    assert.deepEqual(listReply.result.tools.map((tool) => tool.name).sort(), [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);

    const searchReply = frames.find((m) => m.id === 3);
    assert.ok(searchReply?.result);
    assert.equal(searchReply.result.isError, true);
    assert.equal(searchReply.result.structuredContent, undefined);
    const text = searchReply.result.content?.[0]?.text ?? '';
    assert.match(text, /^AUDIT_UNAVAILABLE: /);
    assert.equal(text.includes(secretChunk), false);
    assert.equal(text.includes('Annual enterprise refunds'), false);
  }
});

test('--help and -h print usage only to stderr and keep stdout empty', async () => {
  for (const flag of ['--help', '-h']) {
    const res = await runCli([flag]);
    assert.equal(res.code, 0);
    assert.equal(res.stdout, '');
    assert.match(res.stderr, /knolo-mcp --config <absolute-path>/);
    assert.match(res.stderr, /Stdout is MCP JSON-RPC only/);
  }
});

test('reportKnoloMcpFailure and formatKnoloMcpStdioError handle revoked Proxy and throwing error getters with zero stdout', async () => {
  const { formatKnoloMcpStdioError } = await import(cliModuleUrl);
  const rev = Proxy.revocable(new Error('revoked'), {});
  rev.revoke();
  assert.equal(formatKnoloMcpStdioError(rev.proxy), 'stdio transport error');

  const throwingErr = new Error('ignored');
  Object.defineProperty(throwingErr, 'message', {
    get() {
      throw new Error('boom');
    },
  });
  assert.equal(formatKnoloMcpStdioError(throwingErr), 'stdio transport error');

  for (const mode of ['revoked', 'getter']) {
    const script = `
      import { reportKnoloMcpFailure } from ${JSON.stringify(cliModuleUrl)};
      if (${JSON.stringify(mode)} === 'revoked') {
        const rev = Proxy.revocable(new Error('revoked'), {});
        rev.revoke();
        reportKnoloMcpFailure(rev.proxy);
      } else {
        const err = new Error('ignored');
        Object.defineProperty(err, 'message', {
          get() { throw new Error('getter-boom'); },
        });
        reportKnoloMcpFailure(err);
      }
    `;
    const childRes = await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ['--input-type=module', '-e', script],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (c) => {
        stdout += c;
      });
      child.stderr.on('data', (c) => {
        stderr += c;
      });
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
    assert.equal(childRes.code, 1);
    assert.equal(childRes.stdout, '');
    assert.equal(childRes.stderr.trim(), 'knolo-mcp: unknown error');
  }
});
