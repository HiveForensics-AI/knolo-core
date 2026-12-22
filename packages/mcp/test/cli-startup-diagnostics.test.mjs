import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evaluateKar } from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { KnoloPluginError } from '@knolo/tools';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { reportKnoloMcpFailure } from '../dist/cli.js';
import { loadKnoloMcpConfigFile } from '../dist/config.js';
import { createKnoloMcp } from '../dist/index.js';

const supportSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`;

async function createKarSupportMount(root) {
  const policy = makePolicy('mcp:reader');
  const image = createKnowledgeImageV5({
    actor: 'kar-v1-support',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(
          'The customer may cancel. This sentence is evidence for the plan.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(supportSource);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'support-policy.json');
  const graphPath = path.join(root, 'support-graph.json');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);
  return {
    mount: {
      id: 'support',
      path: imagePath,
      sha256: hash(image.bytes),
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['mcp'],
      principal: 'mcp:reader',
      kar: { graphPath, graphSha256: hash(graphBytes) },
    },
    proposition: 'What evidence supports cancellation?',
    plan: {
      version: 1,
      anchor: {
        mode: 'supplied',
        witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'evidence' }],
      },
      frontierMap: { permits: 'F_S' },
      depth: 2,
      cardinalityBound: 8,
      coverageMode: 'requirements',
      requirements: {
        F_S: ['cancel-allowed'],
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      },
      floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
      profile: 'minimum-cover',
      asOf: '2026-06-01',
      minAuthority: null,
      bounds: {
        maxAnchorNodes: 8,
        maxClosureNodes: 32,
        maxClosureEdges: 32,
        maxFrontierEvidence: 8,
        maxRequirementsPerFrontier: 4,
        maxEvidenceBindings: 8,
        maxCoverVisits: 1000,
      },
      lexical: null,
    },
  };
}

const binPath = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.url));
const SECRET_CHUNK_TEXT =
  'Annual enterprise refunds require VP finance approval within 30 days.';

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makePolicy(principal = 'mcp:reader') {
  return {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'chunk' },
    ],
  };
}

async function createFixture(t, overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-diag-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const principal = 'mcp:reader';
  const policy = makePolicy(principal);
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(SECRET_CHUNK_TEXT),
        meta: { title: 'Enterprise Refunds' },
      },
    ],
  });
  const imagePath = path.join(root, 'image.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await mkdir(auditDir, { mode: 0o700 });
  const config = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'docs',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal,
      },
    ],
    ...overrides,
  };
  return { root, config, imagePath, policyPath, auditDir };
}

function runCli(args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [binPath, ...args], {
      env,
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
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`knolo-mcp timed out\n${stderr}`));
    }, 10_000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
    child.stdin.end();
  });
}

function parseStdoutFrames(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  return trimmed.split('\n').map((line) => JSON.parse(line));
}

function waitForMessage(getStdout, predicate) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const lines = getStdout().split('\n');
      lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch (error) {
          reject(new Error(`Non-JSON-RPC line on stdout: ${line}`));
          return;
        }
        if (predicate(parsed)) {
          resolve(parsed);
          return;
        }
      }
      if (Date.now() - started > 10_000) {
        reject(
          new Error(`Timed out waiting for message. stdout=${getStdout()}`)
        );
        return;
      }
      setTimeout(tick, 10);
    };
    tick();
  });
}

function textOf(result) {
  return result.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

test('loadKnoloMcpConfigFile rejects a non-regular file path with IMAGE_UNAVAILABLE', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-dir-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(
    () => loadKnoloMcpConfigFile(dir),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_UNAVAILABLE' &&
      /not a regular file/i.test(error.message)
  );
});

test('reportKnoloMcpFailure guards mutated and throwing KnoloPluginError fields', () => {
  const originalError = console.error;
  const originalExit = process.exit;
  const logged = [];
  const exits = [];
  const EXIT_SENTINEL = Symbol('exit');
  console.error = (...args) => logged.push(args.join(' '));
  process.exit = (code) => {
    exits.push(code);
    throw EXIT_SENTINEL;
  };
  try {
    const blankCode = new KnoloPluginError('QUERY_INVALID', 'details');
    Object.defineProperty(blankCode, 'code', { value: '   ' });
    assert.throws(
      () => reportKnoloMcpFailure(blankCode),
      (err) => err === EXIT_SENTINEL
    );

    const throwingGetter = new KnoloPluginError('QUERY_INVALID', 'details');
    Object.defineProperty(throwingGetter, 'message', {
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(
      () => reportKnoloMcpFailure(throwingGetter),
      (err) => err === EXIT_SENTINEL
    );

    const valid = new KnoloPluginError('IMAGE_UNAVAILABLE', 'missing config');
    assert.throws(
      () => reportKnoloMcpFailure(valid),
      (err) => err === EXIT_SENTINEL
    );
  } finally {
    console.error = originalError;
    process.exit = originalExit;
  }

  assert.deepEqual(exits, [1, 1, 1]);
  assert.equal(
    logged[0],
    'knolo-mcp: IMAGE_UNAVAILABLE: Knolo startup failed.'
  );
  assert.equal(
    logged[1],
    'knolo-mcp: IMAGE_UNAVAILABLE: Knolo startup failed.'
  );
  assert.equal(logged[2], 'knolo-mcp: IMAGE_UNAVAILABLE: missing config');
});

test('missing, unreadable, and invalid config files fail closed on stderr with empty stdout', async (t) => {
  const { root, config } = await createFixture(t);
  const missingPath = path.join(root, 'does-not-exist.json');

  const missingFlag = await runCli(['--config', missingPath]);
  assert.notEqual(missingFlag.code, 0);
  assert.equal(missingFlag.stdout, '');
  assert.match(missingFlag.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);
  assert.doesNotMatch(missingFlag.stderr, /serving stdio/);

  const missingEnv = await runCli([], {
    ...process.env,
    KNOLO_MCP_CONFIG: missingPath,
  });
  assert.notEqual(missingEnv.code, 0);
  assert.equal(missingEnv.stdout, '');
  assert.match(missingEnv.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);
  assert.doesNotMatch(missingEnv.stderr, /serving stdio/);

  const dirResult = await runCli(['--config', root]);
  assert.notEqual(dirResult.code, 0);
  assert.equal(dirResult.stdout, '');
  assert.match(dirResult.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);
  assert.match(dirResult.stderr, /not a regular file/i);
  assert.doesNotMatch(dirResult.stderr, /serving stdio/);

  if (typeof process.getuid === 'function' && process.getuid() !== 0) {
    const unreadablePath = path.join(root, 'unreadable.json');
    await writeFile(unreadablePath, JSON.stringify(config));
    await chmod(unreadablePath, 0o000);
    t.after(() => chmod(unreadablePath, 0o600).catch(() => {}));
    const unreadable = await runCli(['--config', unreadablePath]);
    assert.notEqual(unreadable.code, 0);
    assert.equal(unreadable.stdout, '');
    assert.match(unreadable.stderr, /^knolo-mcp: IMAGE_UNAVAILABLE: /);
    assert.doesNotMatch(unreadable.stderr, /serving stdio/);
  }

  const badJsonPath = path.join(root, 'bad.json');
  await writeFile(badJsonPath, '{not json');
  const badJson = await runCli(['--config', badJsonPath]);
  assert.notEqual(badJson.code, 0);
  assert.equal(badJson.stdout, '');
  assert.match(badJson.stderr, /^knolo-mcp: IMAGE_INVALID: /);
  assert.doesNotMatch(badJson.stderr, /serving stdio/);

  const badSchemaPath = path.join(root, 'bad-schema.json');
  await writeFile(
    badSchemaPath,
    JSON.stringify({ ...config, auditDir: 'relative/audit' })
  );
  const badSchema = await runCli(['--config', badSchemaPath]);
  assert.notEqual(badSchema.code, 0);
  assert.equal(badSchema.stdout, '');
  assert.match(badSchema.stderr, /^knolo-mcp: IMAGE_INVALID: /);
  assert.doesNotMatch(badSchema.stderr, /serving stdio/);
});

test('unwritable auditDir over stdio returns AUDIT_UNAVAILABLE without leaking chunk text or polluting stdout', async (t) => {
  const { root, config } = await createFixture(t);
  const blocker = path.join(root, 'not-a-directory');
  await writeFile(blocker, 'blocked');
  config.auditDir = path.join(blocker, 'audit');
  const configPath = path.join(root, 'blocked.json');
  await writeFile(configPath, JSON.stringify(config));

  const child = spawn(process.execPath, [binPath, '--config', configPath], {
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
  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'diag-smoke', version: '0.0.0' },
      },
    });
    const init = await waitForMessage(
      () => stdout,
      (msg) => msg.id === 1
    );
    assert.equal(init.result.serverInfo.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 1 },
      },
    });
    const search = await waitForMessage(
      () => stdout,
      (msg) => msg.id === 2
    );
    assert.equal(search.result.isError, true);
    assert.equal(search.result.structuredContent, undefined);
    const text = textOf(search.result);
    assert.match(text, /^AUDIT_UNAVAILABLE: /);
    assert.equal(text.includes(SECRET_CHUNK_TEXT), false);
    assert.equal(text.includes('Annual enterprise refunds'), false);
    assert.equal(stdout.includes('Annual enterprise refunds'), false);
    assert.equal(stderr.includes('Annual enterprise refunds'), false);
  } finally {
    child.stdin.end();
    await new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 3_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  const frames = parseStdoutFrames(stdout);
  assert.ok(frames.length >= 2);
  for (const frame of frames) {
    assert.equal(frame.jsonrpc, '2.0');
  }
  assert.doesNotMatch(stdout, /knolo-mcp:/);
  assert.match(stderr, /knolo-mcp: serving stdio/);
});

test('KAR and Cortex tools return AUDIT_UNAVAILABLE with no structuredContent when auditDir is unwritable', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-kar-diag-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sample = await createKarSupportMount(root);
  const blocker = path.join(root, 'not-a-directory');
  await writeFile(blocker, 'blocked');
  const { server, graphs } = await createKnoloMcp({
    agentId: 'mcp',
    auditDir: path.join(blocker, 'audit'),
    mounts: [sample.mount],
  });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'kar-diag', version: '0.0.0' });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  try {
    const pinned = graphs.get('support');
    const validKarResult = evaluateKar(pinned.session, {
      proposition: sample.proposition,
      plan: sample.plan,
    });

    const evalRes = await client.callTool({
      name: 'knolo_kar_evaluate',
      arguments: {
        mountId: 'support',
        proposition: sample.proposition,
        plan: sample.plan,
      },
    });
    assert.equal(evalRes.isError, true);
    assert.equal(evalRes.structuredContent, undefined);
    assert.match(textOf(evalRes), /^AUDIT_UNAVAILABLE: /);

    const verifyRes = await client.callTool({
      name: 'knolo_kar_verify',
      arguments: {
        mountId: 'support',
        proposition: sample.proposition,
        plan: sample.plan,
        result: validKarResult,
      },
    });
    assert.equal(verifyRes.isError, true);
    assert.equal(verifyRes.structuredContent, undefined);
    assert.match(textOf(verifyRes), /^AUDIT_UNAVAILABLE: /);

    const cortexRes = await client.callTool({
      name: 'knolo_cortex_verify',
      arguments: {
        mountId: 'support',
        answer: { question: 'refunds?' },
      },
    });
    assert.equal(cortexRes.isError, true);
    assert.equal(cortexRes.structuredContent, undefined);
    assert.match(textOf(cortexRes), /^AUDIT_UNAVAILABLE: /);
  } finally {
    await client.close();
  }
});
