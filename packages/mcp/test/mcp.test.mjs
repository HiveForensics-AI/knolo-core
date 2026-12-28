import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '@knolo/core';
import { askCortex, createCortexSession } from '@knolo/core/cortex';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  renderKarDossier,
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';

let networkCalls = 0;
function rejectNetwork() {
  networkCalls += 1;
  throw new Error('network disabled');
}
globalThis.fetch = rejectNetwork;
http.request = rejectNetwork;
http.get = rejectNetwork;
https.request = rejectNetwork;
https.get = rejectNetwork;

const [{ Client }, { InMemoryTransport }, mcp] = await Promise.all([
  import('@modelcontextprotocol/client'),
  import('@modelcontextprotocol/server'),
  import('../dist/index.js'),
]);

const { createKnoloMcp, openKnoloMcp } = mcp;
const binPath = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.url));
const encoder = new TextEncoder();
const toolNames = ['knolo_search', 'knolo_get', 'knolo_verify', 'knolo_status'];
const evidenceToolNames = [
  'knolo_kar_evaluate',
  'knolo_kar_verify',
  'knolo_cortex_verify',
];
const karExpectedPath = fileURLToPath(
  new URL('../../../conformance/kar/v1/expected.json', import.meta.url)
);

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function defaultObjects() {
  return [
    {
      kind: 'chunk',
      bytes: encoder.encode(
        'Annual enterprise refunds are available within 30 days.'
      ),
      meta: { namespace: 'support' },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Monthly plans are available within 14 days.'),
      meta: { namespace: 'support' },
    },
  ];
}

function allowPolicy() {
  return {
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
}

async function fixture(overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-'));
  const policy = overrides.policy ?? allowPolicy();
  const image = createKnowledgeImageV5({
    policy,
    objects: overrides.objects ?? defaultObjects(),
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(overrides.policyOnDisk ?? policy));
  const config = {
    agentId: overrides.agentId ?? 'mcp',
    auditDir: overrides.auditDir ?? path.join(root, 'audit'),
    mounts: [
      {
        id: 'support-policy',
        path: overrides.path ?? imagePath,
        sha256: overrides.sha256 ?? hash(image.bytes),
        stateRoot: overrides.stateRoot ?? image.stateRoot,
        policyPath: overrides.policyPath ?? policyPath,
        agents: overrides.agents ?? ['mcp'],
        principal: overrides.principal ?? 'mcp:reader',
      },
    ],
  };
  if (overrides.sessionId !== undefined) {
    config.sessionId = overrides.sessionId;
  }
  for (const key of [
    'maxHits',
    'maxExcerptBytes',
    'maxQueryBytes',
    'maxImageBytes',
    'maxAuditRecords',
    'maxAuditBytes',
  ]) {
    if (overrides[key] !== undefined) config[key] = overrides[key];
  }
  return { root, image, imagePath, policyPath, config };
}

async function connected(config) {
  const opened = await createKnoloMcp(config);
  const client = new Client({ name: 'knolo-mcp-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    opened.server.connect(serverTransport),
  ]);
  return { ...opened, client };
}

async function serveFile(config, root) {
  const configPath = path.join(root, 'knolo-mcp.json');
  await writeFile(configPath, `${JSON.stringify(config)}\n`);
  const opened = await openKnoloMcp(configPath);
  const client = new Client({ name: 'knolo-mcp-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    opened.server.connect(serverTransport),
  ]);
  return { ...opened, client, configPath };
}

function imageWith(texts) {
  return createKnowledgeImageV5({
    policy: allowPolicy(),
    objects: texts.map((text) => ({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { namespace: 'support' },
    })),
  });
}

async function stampFile(filePath, offsetMs) {
  const when = new Date(Date.now() + offsetMs);
  await utimes(filePath, when, when);
}

async function call(client, name, args = {}) {
  return client.callTool({ name, arguments: args });
}

function textOf(result) {
  assert.equal(result.content[0].type, 'text');
  return result.content[0].text;
}

test('lists exactly four read-only tools and keeps caller identity in config', async () => {
  const { config, image, root } = await fixture();
  const { client, service } = await connected(config);
  try {
    const listed = await client.listTools();
    assert.deepEqual(
      listed.tools.map((tool) => tool.name).sort(),
      [...toolNames].sort()
    );
    for (const tool of listed.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.inputSchema.properties?.agentId, undefined);
      assert.equal(tool.inputSchema.properties?.sessionId, undefined);
    }
    const search = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
      limit: 4,
    });
    assert.notEqual(search.isError, true);
    const body = search.structuredContent;
    assert.equal(body.version, 1);
    assert.equal(body.hits.length, 1);
    assert.equal(body.hits[0].stateRoot, image.stateRoot);
    assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
    assert.equal(body.receipts[0].match, 'all');
    assert.equal(body.hits[0].match, 'all');
    const receiptPath = path.join(
      root,
      'audit',
      `${body.receipts[0].receiptId}.json`
    );
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
    assert.equal(receipt.version, 'openclaw-knolo-query-v1');
    assert.equal(receipt.caller.agentId, 'mcp');
    assert.equal(receipt.caller.sessionId, 'knolo-mcp-test');
    assert.equal(receipt.match, 'all');
    assert.equal(receipt.queryResult.plan.search, null);
    const nulled = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
      imageIds: null,
      limit: null,
    });
    assert.notEqual(nulled.isError, true);
    assert.equal(nulled.structuredContent.hits.length, 1);
    assert.match(
      nulled.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
    assert.equal(receipt.queryResult.plan.textQuery.mode, 'all');
    await service.verifyReceipt(body.receipts[0].receiptId);

    const got = await call(client, 'knolo_get', {
      imageId: 'support-policy',
      objectId: body.hits[0].objectId,
      stateRoot: image.stateRoot,
    });
    assert.equal(got.structuredContent.content, body.hits[0].excerpt);
    const verified = await call(client, 'knolo_verify', {});
    assert.equal(verified.structuredContent.results[0].valid, true);
    const verifiedNull = await call(client, 'knolo_verify', { imageId: null });
    assert.notEqual(verifiedNull.isError, true);
    assert.equal(verifiedNull.structuredContent.results[0].valid, true);
    const status = await call(client, 'knolo_status', {});
    assert.deepEqual(status.structuredContent.mounts, [
      {
        imageId: 'support-policy',
        stateRoot: image.stateRoot,
        source: 'local',
        status: 'ready',
      },
    ]);
  } finally {
    await client.close();
  }
});

test('search excerpts and subsequent pages preserve leading U+FEFF', async () => {
  const firstPage = '\uFEFFAnnual refunds: ';
  const secondPage = '\uFEFF30 days.';
  const bytes = encoder.encode(firstPage + secondPage);
  const pageBytes = encoder.encode(firstPage).length;
  const { config, root } = await fixture({
    maxExcerptBytes: pageBytes,
    objects: [{ kind: 'chunk', bytes, meta: { namespace: 'support' } }],
  });
  const { client } = await connected(config);
  try {
    const search = await call(client, 'knolo_search', { query: 'refunds' });
    assert.notEqual(search.isError, true);
    assert.equal(search.structuredContent.hits.length, 1);
    const [hit] = search.structuredContent.hits;
    const next = await call(client, 'knolo_get', {
      imageId: hit.imageId,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
      start: hit.end,
    });
    assert.notEqual(next.isError, true);
    const page = next.structuredContent;
    assert.deepEqual(
      [
        [hit.start, hit.end, hit.excerpt],
        [page.start, page.end, page.content],
      ],
      [
        [0, pageBytes, firstPage],
        [pageBytes, bytes.length, secondPage],
      ]
    );
  } finally {
    await client.close();
    await rm(root, { force: true, recursive: true });
  }
});

test('startup fails closed on pin and policy mismatches', async () => {
  const wrongHash = await fixture({
    sha256: 'a'.repeat(64),
  });
  await assert.rejects(
    () => createKnoloMcp(wrongHash.config),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );

  const wrongRoot = await fixture({
    stateRoot: `sha256-${'b'.repeat(64)}`,
  });
  await assert.rejects(
    () => createKnoloMcp(wrongRoot.config),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );

  const mismatched = await fixture({
    policyOnDisk: {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'mcp:someone-else',
          kind: 'chunk',
        },
      ],
    },
  });
  await assert.rejects(
    () => createKnoloMcp(mismatched.config),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );

  const relative = await fixture();
  relative.config.mounts[0].path = 'support.v5';
  await assert.rejects(
    () => createKnoloMcp(relative.config),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
});

test('authorization, stale roots, unknown objects, and limits fail closed', async () => {
  const hidden = await fixture({ agents: ['other'] });
  const hiddenClient = await connected(hidden.config);
  try {
    const denied = await call(hiddenClient.client, 'knolo_search', {
      query: 'refunds',
    });
    assert.match(textOf(denied), /^ACCESS_DENIED: /);
  } finally {
    await hiddenClient.client.close();
  }

  const blocked = await fixture({
    policy: {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'mcp:other',
          kind: 'chunk',
        },
      ],
    },
    principal: 'mcp:reader',
  });
  const blockedClient = await connected(blocked.config);
  try {
    const denied = await call(blockedClient.client, 'knolo_search', {
      query: 'refunds',
    });
    assert.match(textOf(denied), /^ACCESS_DENIED: /);
    const deniedNoMatch = await call(blockedClient.client, 'knolo_search', {
      query: 'nonexistentterm',
    });
    assert.match(textOf(deniedNoMatch), /^ACCESS_DENIED: /);
    const deniedExistingObject = await call(blockedClient.client, 'knolo_get', {
      imageId: 'support-policy',
      objectId: blocked.image.objects[0].id,
      stateRoot: blocked.image.stateRoot,
    });
    assert.match(textOf(deniedExistingObject), /^ACCESS_DENIED: /);
    const deniedMissingObject = await call(blockedClient.client, 'knolo_get', {
      imageId: 'support-policy',
      objectId: 'missing-object',
      stateRoot: blocked.image.stateRoot,
    });
    assert.match(textOf(deniedMissingObject), /^ACCESS_DENIED: /);
    assert.deepEqual(
      await readdir(blocked.config.auditDir).catch(() => []),
      []
    );
  } finally {
    await blockedClient.client.close();
  }

  const { config, image } = await fixture();
  const { client } = await connected(config);
  try {
    const stale = await call(client, 'knolo_get', {
      imageId: 'support-policy',
      objectId: image.objects[0].id,
      stateRoot: `sha256-${'0'.repeat(64)}`,
    });
    assert.match(textOf(stale), /^STATE_ROOT_MISMATCH: /);
    const missing = await call(client, 'knolo_get', {
      imageId: 'support-policy',
      objectId: 'missing-object',
      stateRoot: image.stateRoot,
    });
    assert.match(textOf(missing), /^NOT_FOUND: /);
    const blank = await call(client, 'knolo_search', { query: '   ' });
    assert.match(textOf(blank), /^QUERY_INVALID: /);
  } finally {
    await client.close();
  }

  const oversizeConfig = await fixture({ maxQueryBytes: 4 });
  const oversizeClient = await connected(oversizeConfig.config);
  try {
    const oversize = await call(oversizeClient.client, 'knolo_search', {
      query: 'refunds',
    });
    assert.match(textOf(oversize), /^QUERY_INVALID: /);
  } finally {
    await oversizeClient.client.close();
  }

  const capped = await fixture({ maxHits: 1, maxExcerptBytes: 8 });
  const cappedClient = await connected(capped.config);
  try {
    const clamped = await call(cappedClient.client, 'knolo_search', {
      query: 'available',
      limit: 50,
    });
    assert.notEqual(clamped.isError, true);
    assert.equal(clamped.structuredContent.hits.length, 1);
    assert.ok(
      Buffer.byteLength(clamped.structuredContent.hits[0].excerpt) <= 8
    );
  } finally {
    await cappedClient.client.close();
  }
});

test('an unwritable audit directory returns no hits', async () => {
  const { root, config } = await fixture();
  const blocker = path.join(root, 'not-a-directory');
  await writeFile(blocker, 'blocked');
  config.auditDir = path.join(blocker, 'audit');
  const { client } = await connected(config);
  try {
    const failed = await call(client, 'knolo_search', { query: 'refunds' });
    assert.match(textOf(failed), /^AUDIT_UNAVAILABLE: /);
    assert.equal(failed.structuredContent, undefined);
  } finally {
    await client.close();
  }
});

test('audit retention removes the oldest receipt and it no longer verifies', async () => {
  const { root, config } = await fixture({ maxAuditRecords: 2 });
  const { client, service } = await connected(config);
  const auditDir = path.join(root, 'audit');
  const receiptIds = [];
  try {
    for (let index = 0; index < 3; index += 1) {
      const search = await call(client, 'knolo_search', { query: 'refunds' });
      assert.notEqual(search.isError, true);
      const receiptId = search.structuredContent.receipts[0].receiptId;
      receiptIds.push(receiptId);
      await stampFile(
        path.join(auditDir, `${receiptId}.json`),
        (index - 3) * 60_000
      );
    }
    const kept = (await readdir(auditDir)).filter((name) =>
      name.endsWith('.json')
    );
    assert.deepEqual(
      kept.sort(),
      receiptIds
        .slice(1)
        .map((id) => `${id}.json`)
        .sort()
    );
    await assert.rejects(
      () => service.verifyReceipt(receiptIds[0]),
      (error) => error instanceof KnoloPluginError && error.code === 'NOT_FOUND'
    );
    await service.verifyReceipt(receiptIds[2]);
  } finally {
    await client.close();
  }

  const tiny = await fixture({ maxAuditBytes: 16 });
  const tinyClient = await connected(tiny.config);
  try {
    const failed = await call(tinyClient.client, 'knolo_search', {
      query: 'refunds',
    });
    assert.match(textOf(failed), /^AUDIT_UNAVAILABLE: /);
    assert.equal(failed.structuredContent, undefined);
  } finally {
    await tinyClient.client.close();
  }
});

test('stdio stdout is only JSON-RPC and bad config exits first', async () => {
  const { config } = await fixture();
  const configPath = path.join(path.dirname(config.auditDir), 'mcp.json');
  await writeFile(configPath, JSON.stringify(config));
  const smoke = spawn(process.execPath, [binPath, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  smoke.stdout.setEncoding('utf8');
  smoke.stderr.setEncoding('utf8');
  smoke.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  smoke.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const send = (message) => {
    smoke.stdin.write(`${JSON.stringify(message)}\n`);
  };
  send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'smoke', version: '0.0.0' },
    },
  });
  const initialize = await waitFor(
    () => completeMessages(stdout),
    (message) => message.id === 1
  );
  assert.equal(initialize.result.serverInfo.name, 'knolo');
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const listed = await waitFor(
    () => completeMessages(stdout),
    (message) => message.id === 2
  );
  assert.deepEqual(
    listed.result.tools.map((tool) => tool.name).sort(),
    [...toolNames].sort()
  );
  smoke.stdin.end();
  await stop(smoke);
  for (const line of completeMessages(stdout)) {
    assert.equal(line.jsonrpc, '2.0');
  }
  assert.match(stderr, /knolo-mcp: serving stdio/);
  assert.doesNotMatch(stdout, /knolo-mcp/);

  const broken = await fixture({ sha256: 'c'.repeat(64) });
  const brokenPath = path.join(
    path.dirname(broken.config.auditDir),
    'bad.json'
  );
  await writeFile(brokenPath, JSON.stringify(broken.config));
  const failed = await runUntilExit([binPath, '--config', brokenPath]);
  assert.equal(failed.stdout, '');
  assert.notEqual(failed.code, 0);
  assert.match(failed.stderr, /IMAGE_INVALID/);

  const missing = await runUntilExit([binPath]);
  assert.equal(missing.stdout, '');
  assert.notEqual(missing.code, 0);
  assert.match(missing.stderr, /QUERY_INVALID/);

  const karBroken = await fixture();
  const brokenGraph = path.join(karBroken.root, 'graph.json');
  await writeFile(brokenGraph, '{}\n');
  karBroken.config.mounts[0].kar = {
    graphPath: brokenGraph,
    graphSha256: 'd'.repeat(64),
  };
  const karConfigPath = path.join(karBroken.root, 'kar.json');
  await writeFile(karConfigPath, JSON.stringify(karBroken.config));
  const karFailed = await runUntilExit([binPath, '--config', karConfigPath]);
  assert.equal(karFailed.stdout, '');
  assert.notEqual(karFailed.code, 0);
  assert.match(karFailed.stderr, /IMAGE_INVALID/);
  assert.match(karFailed.stderr, /SHA-256/);
});

test('an unlisted agentId exits before stdio starts', async () => {
  const { root, config } = await fixture({ agents: ['other'] });
  const configPath = path.join(root, 'unlisted-agent.json');
  await writeFile(configPath, `${JSON.stringify(config)}\n`);
  const failed = await runUntilExit([binPath, '--config', configPath]);
  assert.equal(failed.stdout, '');
  assert.notEqual(failed.code, 0);
  assert.match(failed.stderr, /IMAGE_INVALID/);
  assert.match(
    failed.stderr,
    /agentId mcp is not listed in any mount's agents array/
  );
});

test('pinned graphs add read-only KAR and Cortex tools', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-kar-'));
  const workspace = await buildKarWorkspace(root);
  const expected = JSON.parse(await readFile(karExpectedPath, 'utf8'));
  const expectedById = new Map(
    expected.vectors.map((vector) => [vector.id, vector])
  );
  const { client, service } = await connected({
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: workspace.mounts,
  });
  try {
    const listed = await client.listTools();
    assert.deepEqual(
      listed.tools.map((tool) => tool.name).sort(),
      [...toolNames, ...evidenceToolNames].sort()
    );
    for (const tool of listed.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.inputSchema.properties?.agentId, undefined);
      assert.equal(tool.inputSchema.properties?.sessionId, undefined);
    }
    const evaluateTool = listed.tools.find(
      (tool) => tool.name === 'knolo_kar_evaluate'
    );
    assert.match(evaluateTool.description, /does not mean a claim is proven/);

    for (const item of workspace.cases) {
      const vector = expectedById.get(item.id);
      const evaluated = await call(client, 'knolo_kar_evaluate', {
        mountId: item.id,
        proposition: item.proposition,
        plan: item.plan,
      });
      assert.notEqual(evaluated.isError, true, textOf(evaluated));
      const body = evaluated.structuredContent;
      assert.equal(body.status, vector.status);
      assert.equal(body.code, vector.code);
      assert.equal(body.evidenceIds.length, vector.selected);
      assert.equal(body.roots.karRoot, vector.karRoot);
      assert.equal(body.roots.knowledgeRoot, vector.knowledgeRoot);
      assert.equal(body.roots.semanticRoot, vector.semanticRoot);
      assert.equal(
        body.statement,
        'SATISFIED means evidence requirements were met. It does not mean a claim is proven.'
      );
      const receipt = JSON.parse(
        await readFile(
          path.join(root, 'audit', `${body.receiptId}.json`),
          'utf8'
        )
      );
      assert.equal(receipt.version, 'knolo-mcp-evidence-receipt-v1');
      assert.equal(receipt.tool, 'knolo_kar_evaluate');
      assert.equal(receipt.caller.agentId, 'mcp');
      assert.equal(receipt.caller.sessionId, 'knolo-mcp-test');
      assert.equal(receipt.outcome.status, vector.status);
      assert.equal(receipt.outcome.roots.karRoot, vector.karRoot);
      assert.equal(
        receipt.recordDigest,
        hash(stableJson(withoutDigest(receipt)))
      );
      assert.equal('plan' in receipt, false);
      await assert.rejects(
        () => service.verifyReceipt(body.receiptId),
        (error) =>
          error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
      );
    }

    const support = workspace.cases.find((item) => item.id === 'support');
    const session = createKarSession({
      image: support.image,
      graph: support.graph,
    });
    const evaluation = evaluateKar(session, {
      proposition: support.proposition,
      plan: support.plan,
    });
    const verified = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      result: evaluation,
    });
    assert.equal(verified.structuredContent.ok, true);
    assert.equal(verified.structuredContent.code, 'VERIFIED');
    const verifiedWithNullDossier = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      result: evaluation,
      dossier: null,
    });
    assert.equal(verifiedWithNullDossier.structuredContent.ok, true);
    assert.equal(verifiedWithNullDossier.structuredContent.code, 'VERIFIED');
    const neither = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      result: null,
      dossier: null,
    });
    assert.match(textOf(neither), /exactly one of result or dossier/);

    const tampered = JSON.parse(JSON.stringify(evaluation));
    tampered.certificate.roots.karRoot = flipDigest(
      tampered.certificate.roots.karRoot
    );
    const tamper = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      result: tampered,
    });
    assert.equal(tamper.structuredContent.ok, false);
    assert.equal(tamper.structuredContent.code, 'KAR_RESULT_MISMATCH');
    assert.equal(tamper.isError, undefined);

    const dossier = createKarDossier({
      image: support.image,
      graph: support.graph,
      plan: support.plan,
      proposition: support.proposition,
    });
    const markdown = renderKarDossier(dossier);
    assert.match(markdown, /Evidence requirements satisfied/);
    const dossierVerdict = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      dossier: {
        manifest: dossier.manifest,
        certificate: dossier.certificate,
        evaluation: dossier.evaluation,
        evidenceMarkdown: markdown,
      },
    });
    assert.equal(dossierVerdict.structuredContent.ok, true);
    const dossierNullOptionals = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      result: null,
      dossier: {
        manifest: dossier.manifest,
        certificate: dossier.certificate,
        evaluation: null,
        evidenceMarkdown: null,
      },
    });
    assert.equal(dossierNullOptionals.structuredContent.ok, true);
    const language = await call(client, 'knolo_kar_verify', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
      dossier: {
        manifest: dossier.manifest,
        certificate: dossier.certificate,
        evaluation: dossier.evaluation,
        evidenceMarkdown: markdown.replace(
          'Evidence requirements satisfied',
          'Claim proven'
        ),
      },
    });
    assert.equal(language.structuredContent.ok, false);
    assert.equal(language.structuredContent.code, 'KAR_RESULT_MISMATCH');

    const cortexSession = await createCortexSession({
      image: workspace.cortexImage.bytes,
    });
    const found = await askCortex(cortexSession, {
      question: 'valve',
      mode: 'find_relevant',
    });
    const cortex = await call(client, 'knolo_cortex_verify', {
      mountId: 'cortex-v5',
      answer: found,
    });
    assert.equal(cortex.structuredContent.ok, true);
    const cortexNullQuestion = await call(client, 'knolo_cortex_verify', {
      mountId: 'cortex-v5',
      question: null,
      answer: found,
    });
    assert.equal(cortexNullQuestion.structuredContent.ok, true);
    assert.equal(cortex.structuredContent.traceRoot, found.receipt.traceRoot);
    assert.match(
      cortex.structuredContent.statement,
      /does not mean the answer is true/
    );
    const tamperedTrace = structuredClone(found);
    tamperedTrace.answer.gaps.push({
      subquestion: found.question,
      reason: 'tampered',
    });
    const cortexTamper = await call(client, 'knolo_cortex_verify', {
      mountId: 'cortex-v5',
      question: 'valve',
      answer: tamperedTrace,
    });
    assert.equal(cortexTamper.structuredContent.ok, false);
    assert.ok(cortexTamper.structuredContent.receiptId);

    // A bound graph puts knowledgeRoot in the trace image identity, even
    // when the mode runs no KAR evaluation. The pinned graph must be used.
    const boundSession = await createCortexSession({
      image: support.image.bytes,
      graph: support.graph,
    });
    const bound = await askCortex(boundSession, {
      question: support.proposition,
      mode: 'find_relevant',
    });
    assert.equal(bound.karEvaluations, undefined);
    assert.equal(typeof bound.image.knowledgeRoot, 'string');
    const boundVerdict = await call(client, 'knolo_cortex_verify', {
      mountId: 'support',
      answer: bound,
    });
    assert.equal(
      boundVerdict.structuredContent.ok,
      true,
      JSON.stringify(boundVerdict.structuredContent)
    );
    assert.equal(
      boundVerdict.structuredContent.traceRoot,
      bound.receipt.traceRoot
    );

    // A trace without a graph still verifies on a mount that pins one.
    const unboundSession = await createCortexSession({
      image: support.image.bytes,
    });
    const unbound = await askCortex(unboundSession, {
      question: support.proposition,
      mode: 'find_relevant',
    });
    const unboundVerdict = await call(client, 'knolo_cortex_verify', {
      mountId: 'support',
      answer: unbound,
    });
    assert.equal(
      unboundVerdict.structuredContent.ok,
      true,
      JSON.stringify(unboundVerdict.structuredContent)
    );

    const before = (await readdir(path.join(root, 'audit'))).filter((name) =>
      name.startsWith('er_')
    ).length;
    const unpinned = await call(client, 'knolo_kar_evaluate', {
      mountId: 'notes',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.match(textOf(unpinned), /^IMAGE_UNAVAILABLE: /);
    assert.equal(unpinned.structuredContent, undefined);
    const after = (await readdir(path.join(root, 'audit'))).filter((name) =>
      name.startsWith('er_')
    ).length;
    assert.equal(after, before);

    const search = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(search.isError, true);
    const queryReceipt = JSON.parse(
      await readFile(
        path.join(
          root,
          'audit',
          `${search.structuredContent.receipts[0].receiptId}.json`
        ),
        'utf8'
      )
    );
    assert.equal(queryReceipt.version, 'openclaw-knolo-query-v1');
    await service.verifyReceipt(search.structuredContent.receipts[0].receiptId);
  } finally {
    await client.close();
  }
});

test('KAR graph pins fail before the server connects', async () => {
  const hashed = await fixture();
  const graphPath = path.join(hashed.root, 'graph.json');
  await writeFile(graphPath, '{}\n');
  hashed.config.mounts[0].kar = {
    graphPath,
    graphSha256: 'ab'.repeat(32),
  };
  await assert.rejects(
    () => createKnoloMcp(hashed.config),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /SHA-256/.test(error.message)
  );

  const unbound = await fixture();
  const unboundPath = path.join(unbound.root, 'unbound.json');
  const unboundBytes = Buffer.from(
    `${JSON.stringify({
      version: 1,
      stateRoot: `sha256-${'ab'.repeat(32)}`,
      objectRoot: `sha256-${'cd'.repeat(32)}`,
      commitDigest: `sha256-${'ef'.repeat(32)}`,
      knowledgeRoot: `sha256-${'01'.repeat(32)}`,
      graph: { version: 1 },
    })}\n`
  );
  await writeFile(unboundPath, unboundBytes);
  unbound.config.mounts[0].kar = {
    graphPath: unboundPath,
    graphSha256: hash(unboundBytes),
  };
  await assert.rejects(
    () => createKnoloMcp(unbound.config),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /not bound to the pinned image/.test(error.message)
  );

  const denied = await fixture({
    policy: { version: 1, default: 'deny' },
  });
  const deniedGraph = path.join(denied.root, 'graph.json');
  await writeFile(deniedGraph, '{}\n');
  denied.config.mounts[0].kar = {
    graphPath: deniedGraph,
    graphSha256: hash(Buffer.from('{}\n')),
  };
  await assert.rejects(
    () => createKnoloMcp(denied.config),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'ACCESS_DENIED' &&
      /denies query access/.test(error.message)
  );

  const relative = await fixture();
  relative.config.mounts[0].kar = {
    graphPath: 'graph.json',
    graphSha256: 'ab'.repeat(32),
  };
  await assert.rejects(
    () => createKnoloMcp(relative.config),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
});

test('oversized plans and a blocked audit directory return no result', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-kar-fail-'));
  const workspace = await buildKarWorkspace(root, ['support']);
  const support = workspace.cases[0];
  const { client } = await connected({
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: workspace.mounts.filter((mount) => mount.id === 'support'),
  });
  try {
    const huge = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: { version: 1, note: 'x'.repeat(70_000) },
    });
    assert.match(textOf(huge), /^QUERY_INVALID: /);
    assert.equal(huge.structuredContent, undefined);
    const names = await readdir(path.join(root, 'audit')).catch(() => []);
    assert.equal(
      names.some((name) => name.startsWith('er_')),
      false
    );
    const bad = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: { version: 1 },
    });
    assert.notEqual(bad.isError, true);
    assert.equal(bad.structuredContent.status, 'PLAN_INVALID');
    assert.equal(bad.structuredContent.code, 'KAR_PLAN_INVALID');
    assert.match(bad.structuredContent.receiptId, /^er_[a-f0-9]{24}$/);
  } finally {
    await client.close();
  }

  const blockedRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-audit-'));
  const blockedWorkspace = await buildKarWorkspace(blockedRoot, ['support']);
  const blocker = path.join(blockedRoot, 'not-a-directory');
  await writeFile(blocker, 'blocked');
  const blocked = await connected({
    agentId: 'mcp',
    auditDir: path.join(blocker, 'audit'),
    mounts: blockedWorkspace.mounts.filter((mount) => mount.id === 'support'),
  });
  try {
    const failed = await call(blocked.client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: blockedWorkspace.cases[0].proposition,
      plan: blockedWorkspace.cases[0].plan,
    });
    assert.match(textOf(failed), /^AUDIT_UNAVAILABLE: /);
    assert.equal(failed.structuredContent, undefined);
  } finally {
    await blocked.client.close();
  }
});

test('a rebuilt image that matches its new pin is served on the next call', async () => {
  const { config, root, imagePath } = await fixture({ maxHits: 1 });
  const { client, configPath } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(first.isError, true);
    assert.match(
      first.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );

    const rebuilt = imageWith([
      'Quarterly hardware rebates are posted on Fridays.',
      'Quarterly hardware rebates include a receipt.',
    ]);
    await writeFile(imagePath, rebuilt.bytes);
    await stampFile(imagePath, 5_000);
    config.mounts[0].sha256 = hash(rebuilt.bytes);
    config.mounts[0].stateRoot = rebuilt.stateRoot;
    config.maxHits = 8;
    config.agentId = 'other';
    await writeFile(configPath, `${JSON.stringify(config)}\n`);

    const removed = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(removed.isError, true);
    assert.equal(removed.structuredContent.hits.length, 0);
    const added = await call(client, 'knolo_search', {
      query: 'hardware rebates',
      limit: 8,
    });
    assert.notEqual(added.isError, true);
    assert.equal(added.structuredContent.hits.length, 1);
    assert.match(
      added.structuredContent.hits[0].excerpt,
      /Quarterly hardware rebates/
    );
    assert.equal(added.structuredContent.hits[0].stateRoot, rebuilt.stateRoot);
    const verified = await call(client, 'knolo_verify', {});
    assert.equal(verified.structuredContent.results[0].valid, true);
    assert.equal(
      verified.structuredContent.results[0].stateRoot,
      rebuilt.stateRoot
    );
    const status = await call(client, 'knolo_status', {});
    assert.equal(
      status.structuredContent.mounts[0].stateRoot,
      rebuilt.stateRoot
    );
  } finally {
    await client.close();
  }
});

test('a changed image is not served until its pin matches', async () => {
  const { config, root, imagePath } = await fixture();
  const { client, configPath } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.match(
      first.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );

    const bytes = await readFile(imagePath);
    bytes[bytes.length - 1] ^= 0xff;
    await writeFile(imagePath, bytes);
    await stampFile(imagePath, 5_000);
    const tampered = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.equal(tampered.isError, true);
    assert.match(
      textOf(tampered),
      /^IMAGE_INVALID: Image support-policy does not match its SHA-256 pin\./
    );
    assert.equal(tampered.structuredContent, undefined);
    assert.doesNotMatch(textOf(tampered), /Annual enterprise refunds/);
    const verified = await call(client, 'knolo_verify', {});
    assert.equal(verified.isError, true);
    assert.match(textOf(verified), /does not match its SHA-256 pin/);
    assert.equal(verified.structuredContent, undefined);

    const rebuilt = imageWith([
      'Quarterly hardware rebates are posted on Fridays.',
    ]);
    await writeFile(imagePath, rebuilt.bytes);
    await stampFile(imagePath, 10_000);
    const stillPinned = await call(client, 'knolo_search', {
      query: 'hardware rebates',
    });
    assert.equal(stillPinned.isError, true);
    assert.match(textOf(stillPinned), /does not match its SHA-256 pin/);
    assert.doesNotMatch(textOf(stillPinned), /Quarterly hardware rebates/);
    assert.doesNotMatch(textOf(stillPinned), /Annual enterprise refunds/);

    config.mounts[0].sha256 = hash(rebuilt.bytes);
    config.mounts[0].stateRoot = rebuilt.stateRoot;
    await writeFile(configPath, `${JSON.stringify(config)}\n`);
    const served = await call(client, 'knolo_search', {
      query: 'hardware rebates',
    });
    assert.notEqual(served.isError, true);
    assert.equal(served.structuredContent.hits.length, 1);
    assert.match(
      served.structuredContent.hits[0].excerpt,
      /Quarterly hardware rebates/
    );
    const verifiedOk = await call(client, 'knolo_verify', {});
    assert.equal(verifiedOk.structuredContent.results[0].valid, true);
    assert.equal(
      verifiedOk.structuredContent.results[0].stateRoot,
      rebuilt.stateRoot
    );
  } finally {
    await client.close();
  }
});

test('an invalid config fails that call and the next matching call is served', async () => {
  const { config, root, imagePath } = await fixture();
  const { client, configPath } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.match(
      first.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
    await stampFile(imagePath, 5_000);
    await writeFile(configPath, '{');
    const broken = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.equal(broken.isError, true);
    assert.match(
      textOf(broken),
      /^IMAGE_INVALID: Knolo MCP config is not valid JSON\./
    );
    assert.equal(broken.structuredContent, undefined);
    assert.doesNotMatch(textOf(broken), /Annual enterprise refunds/);
    await writeFile(configPath, `${JSON.stringify(config)}\n`);
    const again = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(again.isError, true);
    assert.match(
      again.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
  } finally {
    await client.close();
  }
});

test('a config file saved with a UTF-8 byte order mark is served', async () => {
  const { config, root } = await fixture();
  const configPath = path.join(root, 'knolo-mcp-bom.json');
  await writeFile(configPath, `﻿${JSON.stringify(config, null, 2)}\r\n`);
  const opened = await openKnoloMcp(configPath);
  const client = new Client({ name: 'knolo-mcp-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    opened.server.connect(serverTransport),
  ]);
  try {
    const search = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(search.isError, true);
    assert.match(
      search.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
  } finally {
    await client.close();
  }
});

test('a service created without a config path keeps the startup image', async () => {
  const { config, imagePath } = await fixture();
  const { client } = await connected(config);
  try {
    const bytes = await readFile(imagePath);
    bytes[bytes.length - 1] ^= 0xff;
    await writeFile(imagePath, bytes);
    const search = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(search.isError, true);
    assert.match(
      search.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
  } finally {
    await client.close();
  }
});

test('a changed KAR graph is checked before evaluate', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-refresh-kar-'));
  const workspace = await buildKarWorkspace(root, ['support']);
  const support = workspace.cases[0];
  const { client } = await serveFile(
    {
      agentId: 'mcp',
      auditDir: path.join(root, 'audit'),
      mounts: workspace.mounts,
    },
    root
  );
  try {
    const first = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(first.isError, true, textOf(first));
    const graphPath = path.join(root, 'support.kar.json');
    const original = await readFile(graphPath);
    const flipped = Buffer.from(original);
    flipped[flipped.length - 1] ^= 0xff;
    await writeFile(graphPath, flipped);
    await stampFile(graphPath, 5_000);
    const broken = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.equal(broken.isError, true);
    assert.match(
      textOf(broken),
      /^IMAGE_INVALID: KAR graph for support does not match its SHA-256 pin\./
    );
    assert.equal(broken.structuredContent, undefined);
    await writeFile(graphPath, original);
    await stampFile(graphPath, 10_000);
    const again = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(again.isError, true, textOf(again));
    assert.equal(
      again.structuredContent.status,
      first.structuredContent.status
    );
  } finally {
    await client.close();
  }
});

test('a mount removed from the config is no longer served', async () => {
  const { config, root, imagePath } = await fixture();
  const other = imageWith([
    'Quarterly hardware rebates are posted on Fridays.',
  ]);
  const otherPath = path.join(root, 'other.v5');
  await writeFile(otherPath, other.bytes);
  config.mounts.push({
    id: 'other',
    path: otherPath,
    sha256: hash(other.bytes),
    stateRoot: other.stateRoot,
    policyPath: config.mounts[0].policyPath,
    agents: ['mcp'],
    principal: 'mcp:reader',
  });
  const { client, configPath } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.match(
      first.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
    const keptOnly = {
      ...config,
      mounts: config.mounts.filter((mount) => mount.id === 'other'),
    };
    await writeFile(configPath, `${JSON.stringify(keptOnly)}\n`);
    await stampFile(configPath, 5_000);
    const removed = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(removed.isError, true);
    assert.equal(removed.structuredContent.hits.length, 0);
    assert.doesNotMatch(textOf(removed), /Annual enterprise refunds/);
    const kept = await call(client, 'knolo_search', {
      query: 'hardware rebates',
    });
    assert.equal(kept.structuredContent.hits.length, 1);
    assert.match(
      kept.structuredContent.hits[0].excerpt,
      /Quarterly hardware rebates/
    );
    await readFile(imagePath);
  } finally {
    await client.close();
  }
});

test('a refreshed graph keeps the startup agent id', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-agent-'));
  const workspace = await buildKarWorkspace(root, ['support']);
  const support = workspace.cases[0];
  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: workspace.mounts,
  };
  const { client, configPath } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(first.isError, true, textOf(first));
    await writeFile(
      configPath,
      `${JSON.stringify({ ...config, agentId: 'other' })}\n`
    );
    await stampFile(configPath, 5_000);
    const again = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(again.isError, true, textOf(again));
    assert.equal(
      again.structuredContent.status,
      first.structuredContent.status
    );
    const search = await call(client, 'knolo_search', {
      query: support.proposition.split(' ')[0],
    });
    assert.notEqual(search.isError, true, textOf(search));
  } finally {
    await client.close();
  }
});

test('a changed or deleted policy file fails closed until restored', async () => {
  const { config, root, policyPath, image } = await fixture();
  const { client } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(first.isError, true, textOf(first));
    assert.match(
      first.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
    const objectId = first.structuredContent.hits[0].objectId;

    await writeFile(
      policyPath,
      JSON.stringify({
        version: 1,
        default: 'deny',
        rules: [
          {
            effect: 'allow',
            action: 'query',
            principal: 'mcp:other',
            kind: 'chunk',
          },
        ],
      })
    );
    await stampFile(policyPath, 5_000);

    const mismatched = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.equal(mismatched.isError, true);
    assert.match(
      textOf(mismatched),
      /^IMAGE_INVALID: Policy for image support-policy is invalid:/
    );
    assert.equal(mismatched.structuredContent, undefined);
    assert.doesNotMatch(textOf(mismatched), /Annual enterprise refunds/);

    const got = await call(client, 'knolo_get', {
      imageId: 'support-policy',
      objectId,
      stateRoot: image.stateRoot,
    });
    assert.equal(got.isError, true);
    assert.match(textOf(got), /^IMAGE_INVALID: /);

    await unlink(policyPath);
    const missing = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.equal(missing.isError, true);
    assert.match(
      textOf(missing),
      /^IMAGE_INVALID: Policy for image support-policy is invalid:/
    );
    assert.equal(missing.structuredContent, undefined);

    await writeFile(policyPath, JSON.stringify(allowPolicy(), null, 2));
    await stampFile(policyPath, 10_000);
    const restored = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(restored.isError, true, textOf(restored));
    assert.match(
      restored.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('a failed KAR graph reload leaves the previous mounts intact', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-kar-rollback-'));
  const workspace = await buildKarWorkspace(root, ['support']);
  const support = workspace.cases[0];
  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: workspace.mounts,
  };
  const { client, configPath } = await serveFile(config, root);
  try {
    const first = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(first.isError, true, textOf(first));
    assert.match(
      first.structuredContent.hits[0].excerpt,
      /The customer may cancel\./
    );
    assert.equal(
      first.structuredContent.hits[0].stateRoot,
      support.image.stateRoot
    );
    const karBefore = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(karBefore.isError, true, textOf(karBefore));
    assert.equal(karBefore.structuredContent.status, 'SATISFIED');

    const v2 = imageWith(['Quarterly hardware rebates are posted on Fridays.']);
    const v2Path = path.join(root, 'v2.v5');
    const v2GraphPath = path.join(root, 'v2.kar.json');
    await writeFile(v2Path, v2.bytes);
    await writeFile(v2GraphPath, '{}\n');

    const backupPath = path.join(root, 'knolo-mcp.backup.json');
    await rename(configPath, backupPath);
    const v2Config = {
      ...config,
      mounts: [
        {
          ...workspace.mounts[0],
          path: v2Path,
          sha256: hash(v2.bytes),
          stateRoot: v2.stateRoot,
          kar: {
            graphPath: v2GraphPath,
            graphSha256: 'f'.repeat(64),
          },
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(v2Config)}\n`);
    await stampFile(configPath, 5_000);

    const failed = await call(client, 'knolo_search', {
      query: 'hardware rebates',
    });
    assert.equal(failed.isError, true);
    assert.match(
      textOf(failed),
      /^IMAGE_INVALID: KAR graph for support does not match its SHA-256 pin\./
    );
    assert.equal(failed.structuredContent, undefined);

    await rename(backupPath, configPath);

    const rolledBack = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(rolledBack.isError, true, textOf(rolledBack));
    assert.equal(rolledBack.structuredContent.hits.length, 1);
    assert.match(
      rolledBack.structuredContent.hits[0].excerpt,
      /The customer may cancel\./
    );
    assert.equal(
      rolledBack.structuredContent.hits[0].stateRoot,
      support.image.stateRoot
    );

    const absent = await call(client, 'knolo_search', {
      query: 'hardware rebates',
    });
    assert.notEqual(absent.isError, true, textOf(absent));
    assert.equal(absent.structuredContent.hits.length, 0);

    const verified = await call(client, 'knolo_verify', {});
    assert.notEqual(verified.isError, true, textOf(verified));
    assert.equal(
      verified.structuredContent.results[0].stateRoot,
      support.image.stateRoot
    );

    const karAfter = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(karAfter.isError, true, textOf(karAfter));
    assert.equal(karAfter.structuredContent.status, 'SATISFIED');
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('runtime does not call fetch or node http', () => {
  assert.equal(networkCalls, 0);
});

test('source freshness fields are optional and absolute', async () => {
  const { parseKnoloMcpConfig } = await import('../dist/config.js');
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-fresh-'));
  const config = {
    agentId: 'box',
    grokHome: root,
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'skills',
        path: path.join(root, 'skills.v5'),
        sha256: 'ab'.repeat(32),
        stateRoot: `sha256-${'cd'.repeat(32)}`,
        policyPath: path.join(root, 'policy.json'),
        agents: ['box'],
        principal: 'box:reader',
        builtAt: '2026-11-09T00:00:00.000Z',
        sourceDigest: 'ef'.repeat(32),
        sourceRoots: [path.join(root, 'skills')],
      },
    ],
  };
  const parsed = parseKnoloMcpConfig(config);
  assert.equal(parsed.grokHome, root);
  assert.equal(parsed.mounts[0].sourceRoots[0], path.join(root, 'skills'));
  assert.throws(
    () =>
      parseKnoloMcpConfig({
        ...config,
        mounts: [
          {
            ...config.mounts[0],
            sourceRoots: ['skills'],
          },
        ],
      }),
    /source root must be an absolute path/
  );
});

test('knolo_search uses whole words, stopwords, OR, phrases, and partial match', async () => {
  const { config, root } = await fixture({
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('quote and quota stay whole'),
        meta: { path: 'notes/quote.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('a quo mark'),
        meta: { path: 'notes/quo.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('use q for the short token'),
        meta: { path: 'notes/short.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('post the ledger entry'),
        meta: { path: 'skills/ledger.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('how do I start'),
        meta: { path: 'notes/question.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('zebra crossing only'),
        meta: { path: 'notes/zebra.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('annual enterprise refunds are due'),
        meta: { path: 'notes/refunds.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('enterprise customer refunds'),
        meta: { path: 'notes/split.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('billing appears once'),
        meta: { path: 'notes/body.md' },
      },
    ],
  });
  const { client, service } = await connected(config);
  try {
    const listed = await client.listTools();
    const searchTool = listed.tools.find(
      (tool) => tool.name === 'knolo_search'
    );
    assert.match(searchTool.description, /whole word/);
    assert.equal(searchTool.description.includes('exact word'), false);

    const inside = await call(client, 'knolo_search', { query: 'quo' });
    assert.equal(inside.structuredContent.hits.length, 1);
    assert.match(inside.structuredContent.hits[0].excerpt, /a quo mark/);
    assert.equal(inside.structuredContent.receipts[0].match, 'all');

    const letter = await call(client, 'knolo_search', { query: 'q' });
    assert.equal(letter.structuredContent.hits.length, 0);
    assert.equal(letter.structuredContent.receipts[0].match, 'none');

    const quoted = await call(client, 'knolo_search', { query: '"q"' });
    assert.equal(quoted.structuredContent.hits.length, 1);
    assert.match(quoted.structuredContent.hits[0].excerpt, /use q for/);
    assert.equal(quoted.structuredContent.receipts[0].match, 'all');

    const question = await call(client, 'knolo_search', {
      query: 'how do I post to the ledger',
    });
    assert.equal(question.structuredContent.hits.length, 1);
    assert.match(question.structuredContent.hits[0].excerpt, /ledger entry/);
    assert.equal(question.structuredContent.receipts[0].match, 'all');

    const stopwords = await call(client, 'knolo_search', { query: 'how do I' });
    assert.equal(stopwords.structuredContent.hits.length, 0);
    assert.equal(stopwords.structuredContent.receipts[0].match, 'none');

    const either = await call(client, 'knolo_search', {
      query: 'quote OR zebra',
    });
    assert.equal(either.structuredContent.hits.length, 2);
    assert.equal(either.structuredContent.receipts[0].match, 'any');
    const eitherReceipt = JSON.parse(
      await readFile(
        path.join(
          root,
          'audit',
          `${either.structuredContent.receipts[0].receiptId}.json`
        ),
        'utf8'
      )
    );
    assert.equal(eitherReceipt.match, 'any');
    assert.equal(eitherReceipt.queryResult.plan.search, null);
    assert.equal(eitherReceipt.queryResult.plan.textQuery.mode, 'any');
    await service.verifyReceipt(either.structuredContent.receipts[0].receiptId);

    const phrase = await call(client, 'knolo_search', {
      query: '"enterprise refunds"',
    });
    assert.equal(phrase.structuredContent.hits.length, 1);
    assert.match(
      phrase.structuredContent.hits[0].excerpt,
      /annual enterprise refunds/
    );
    assert.equal(phrase.structuredContent.receipts[0].match, 'all');

    const partial = await call(client, 'knolo_search', {
      query: 'billing xylophone',
    });
    assert.equal(partial.structuredContent.hits.length, 1);
    assert.match(partial.structuredContent.hits[0].excerpt, /billing appears/);
    assert.equal(partial.structuredContent.hits[0].match, 'partial');
    assert.equal(partial.structuredContent.receipts[0].match, 'partial');
    const partialReceipt = JSON.parse(
      await readFile(
        path.join(
          root,
          'audit',
          `${partial.structuredContent.receipts[0].receiptId}.json`
        ),
        'utf8'
      )
    );
    assert.equal(partialReceipt.match, 'partial');
    assert.equal(partialReceipt.queryResult.plan.textQuery.mode, 'partial');
    await service.verifyReceipt(
      partial.structuredContent.receipts[0].receiptId
    );
  } finally {
    await client.close();
  }
});

test('knolo_search ignores sentence punctuation around unquoted terms', async () => {
  const { config } = await fixture({
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('post the ledger entry'),
        meta: { path: 'skills/ledger.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('use node.js and c++ here'),
        meta: { path: 'notes/stack.md' },
      },
    ],
  });
  const { client, service } = await connected(config);
  try {
    const single = await call(client, 'knolo_search', { query: 'ledger?' });
    assert.equal(single.structuredContent.hits.length, 1);
    assert.match(single.structuredContent.hits[0].excerpt, /ledger entry/);
    assert.equal(single.structuredContent.receipts[0].match, 'all');

    const question = await call(client, 'knolo_search', {
      query: 'how do I post to the ledger?',
    });
    assert.equal(question.structuredContent.hits.length, 1);
    assert.equal(question.structuredContent.receipts[0].match, 'all');
    await service.verifyReceipt(
      question.structuredContent.receipts[0].receiptId
    );

    const wrapped = await call(client, 'knolo_search', {
      query: '(ledger), entry.',
    });
    assert.equal(wrapped.structuredContent.receipts[0].match, 'all');

    const inner = await call(client, 'knolo_search', {
      query: 'node.js, c++?',
    });
    assert.equal(inner.structuredContent.hits.length, 1);
    assert.match(inner.structuredContent.hits[0].excerpt, /node\.js and c\+\+/);
    assert.equal(inner.structuredContent.receipts[0].match, 'all');
  } finally {
    await client.close();
  }
});

test('receipts record hit count, duration, and the startup caller', async () => {
  const { config, root } = await fixture();
  const { client, service } = await connected(config);
  const second = await fixture({
    agentId: 'reader',
    agents: ['reader'],
    sessionId: 'shift-a',
  });
  const other = await connected(second.config);
  try {
    const search = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
      agentId: 'intruder',
      sessionId: 'chat-9',
    });
    assert.notEqual(search.isError, true);
    const receiptId = search.structuredContent.receipts[0].receiptId;
    const receiptPath = path.join(root, 'audit', `${receiptId}.json`);
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
    assert.equal(receipt.caller.agentId, 'mcp');
    assert.equal(receipt.caller.sessionId, 'knolo-mcp-test');
    assert.equal(receipt.hitCount, 1);
    assert.equal(receipt.hitCount, receipt.authorization.allowedHits.length);
    assert.equal(Number.isSafeInteger(receipt.durationMs), true);
    assert.equal(receipt.durationMs >= 0, true);
    assert.equal(receipt.query, 'enterprise refunds');
    await service.verifyReceipt(receiptId);

    const legacy = { ...receipt };
    delete legacy.hitCount;
    delete legacy.durationMs;
    delete legacy.recordDigest;
    const recordDigest = digestDomain(
      'openclaw-query-receipt',
      canonicalCbor(legacy)
    );
    await writeFile(
      receiptPath,
      `${JSON.stringify({ ...legacy, recordDigest })}\n`
    );
    await service.verifyReceipt(receiptId);

    const shifted = await call(other.client, 'knolo_search', {
      query: 'refunds',
    });
    assert.notEqual(shifted.isError, true);
    const shiftedReceipt = JSON.parse(
      await readFile(
        path.join(
          second.root,
          'audit',
          `${shifted.structuredContent.receipts[0].receiptId}.json`
        ),
        'utf8'
      )
    );
    assert.deepEqual(shiftedReceipt.caller, {
      agentId: 'reader',
      sessionId: 'shift-a',
    });
    assert.notEqual(shiftedReceipt.caller.sessionId, 'knolo-mcp-test');
    await other.service.verifyReceipt(
      shifted.structuredContent.receipts[0].receiptId
    );
  } finally {
    await client.close();
    await other.client.close();
  }
});

function completeMessages(stdout) {
  const parts = stdout.split('\n');
  if (!stdout.endsWith('\n')) parts.pop();
  return parts
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line));
}

async function waitFor(read, predicate) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    try {
      const found = read().find(predicate);
      if (found) return found;
    } catch {
      // A partial stdout chunk can land between reads. The next turn parses it.
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('timed out waiting for an MCP response');
}

function runUntilExit(args) {
  const child = spawn(process.execPath, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stdin.end();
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
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out\n${stderr}`));
    }, 8000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function stop(child) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill();
    }, 1000);
    child.on('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const karBounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 1000,
};

function karPlan(anchor, frontierMap, requirements, floors, patch = {}) {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: anchor, queryTerm: 'evidence' }],
    },
    frontierMap,
    depth: 2,
    cardinalityBound: 8,
    coverageMode: 'requirements',
    requirements: {
      F_S: [],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
      ...requirements,
    },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0', ...floors },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...karBounds },
    lexical: null,
    ...patch,
  };
}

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

const oppositionSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  contract:
    source: contract.txt
relations:
  - from: customer
    type: prohibits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: contract
    requirements:
      - cancel-barred
requirements:
  - cancel-barred
`;

const qualificationSource = `format: ceg-source-1
concepts:
  office:
    label: Office
  record:
    label: Record
evidence:
  exception:
    source: exception.txt
relations:
  - from: office
    type: excepts
    to: record
bindings:
  - concept: record
    evidence: exception
    requirements:
      - litigation-hold
requirements:
  - litigation-hold
`;

const temporalSource = `format: ceg-source-1
concepts:
  office:
    label: Office
  window:
    label: Window
evidence:
  notice:
    source: notice.txt
relations:
  - from: office
    type: during
    to: window
bindings:
  - concept: window
    evidence: notice
    requirements:
      - in-force
    validFrom: 2026-01-01
requirements:
  - in-force
`;

const authoritySource = `format: ceg-source-1
concepts:
  office:
    label: Office
  ruling:
    label: Ruling
evidence:
  order:
    source: order.txt
relations:
  - from: office
    type: cites
    to: ruling
bindings:
  - concept: ruling
    evidence: order
    requirements:
      - cited-order
    authority: 90
requirements:
  - cited-order
`;

const supportDocs = [
  {
    source: 'policy.txt',
    text: 'The customer may cancel. This sentence is evidence for the plan.',
  },
];
const oppositionDocs = [
  {
    source: 'contract.txt',
    text: 'The customer may not cancel. This sentence is evidence for the plan.',
  },
];
const qualificationDocs = [
  {
    source: 'exception.txt',
    text: 'A litigation hold excepts destruction. This sentence is evidence for the plan.',
  },
];
const temporalDocs = [
  {
    source: 'notice.txt',
    text: 'The notice applies from 2026-01-01. This sentence is evidence for the plan.',
  },
];
const authorityDocs = [
  {
    source: 'order.txt',
    text: 'The signed order is authority 90. This sentence is evidence for the plan.',
  },
];

function karCases() {
  const searchPlan = karPlan(
    cegNodeId('customer'),
    { permits: 'F_S' },
    { F_S: ['cancel-allowed'] },
    { F_S: '1' }
  );
  searchPlan.bounds = { ...searchPlan.bounds, maxCoverVisits: 0 };
  const closurePlan = karPlan(
    cegNodeId('customer'),
    { permits: 'F_S' },
    { F_S: ['cancel-allowed'] },
    { F_S: '1' }
  );
  closurePlan.bounds = { ...closurePlan.bounds, maxClosureNodes: 0 };
  return [
    {
      id: 'support',
      actor: 'kar-v1-support',
      docs: supportDocs,
      source: supportSource,
      proposition: 'What evidence supports cancellation?',
      plan: karPlan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      ),
    },
    {
      id: 'opposition',
      actor: 'kar-v1-opposition',
      docs: oppositionDocs,
      source: oppositionSource,
      proposition: 'What evidence opposes cancellation?',
      plan: karPlan(
        cegNodeId('customer'),
        { prohibits: 'F_O' },
        { F_O: ['cancel-barred'] },
        { F_O: '1' }
      ),
    },
    {
      id: 'qualification',
      actor: 'kar-v1-qualification',
      docs: qualificationDocs,
      source: qualificationSource,
      proposition: 'What evidence qualifies retention?',
      plan: karPlan(
        cegNodeId('office'),
        { excepts: 'F_Q' },
        { F_Q: ['litigation-hold'] },
        { F_Q: '1' }
      ),
    },
    {
      id: 'temporal',
      actor: 'kar-v1-temporal',
      docs: temporalDocs,
      source: temporalSource,
      proposition: 'What evidence is in force?',
      plan: karPlan(
        cegNodeId('office'),
        { during: 'F_T' },
        { F_T: ['in-force'] },
        { F_T: '1' }
      ),
    },
    {
      id: 'authority',
      actor: 'kar-v1-authority',
      docs: authorityDocs,
      source: authoritySource,
      proposition: 'What authority is cited?',
      plan: karPlan(
        cegNodeId('office'),
        { cites: 'F_A' },
        { F_A: ['cited-order'] },
        { F_A: '1' },
        { minAuthority: 50 }
      ),
    },
    {
      id: 'supplied-anchor',
      actor: 'kar-v1-supplied-anchor',
      docs: supportDocs,
      source: supportSource,
      proposition: 'Which supplied anchor admits the evidence?',
      plan: karPlan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      ),
    },
    {
      id: 'abstention',
      actor: 'kar-v1-abstention',
      docs: supportDocs,
      source: supportSource,
      proposition: 'What evidence shows the missing permit?',
      plan: karPlan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['missing-permit'] },
        { F_S: '1' }
      ),
    },
    {
      id: 'search-bound',
      actor: 'kar-v1-search-bound',
      docs: supportDocs,
      source: supportSource,
      proposition: 'What evidence supports cancellation?',
      plan: searchPlan,
    },
    {
      id: 'closure-bound',
      actor: 'kar-v1-closure-bound',
      docs: supportDocs,
      source: supportSource,
      proposition: 'What evidence supports cancellation?',
      plan: closurePlan,
    },
    {
      id: 'anchor-rejected',
      actor: 'kar-v1-anchor-rejected',
      docs: supportDocs,
      source: supportSource,
      proposition: 'What evidence supports cancellation?',
      plan: karPlan(
        `sha256-${'ab'.repeat(32)}`,
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      ),
    },
  ];
}

function readerPolicy() {
  return {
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
}

async function writeImageMount(root, id, image, policy, graph) {
  const imagePath = path.join(root, `${id}.v5`);
  const policyPath = path.join(root, `${id}.policy.json`);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const mount = {
    id,
    path: imagePath,
    sha256: hash(image.bytes),
    stateRoot: image.stateRoot,
    policyPath,
    agents: ['mcp'],
    principal: 'mcp:reader',
  };
  if (graph) {
    const graphPath = path.join(root, `${id}.kar.json`);
    const bytes = Buffer.from(`${JSON.stringify(graph)}\n`);
    await writeFile(graphPath, bytes);
    mount.kar = { graphPath, graphSha256: hash(bytes) };
  }
  return mount;
}

async function buildKarWorkspace(root, ids) {
  const policy = readerPolicy();
  const selected = karCases().filter(
    (item) => ids === undefined || ids.includes(item.id)
  );
  const cases = [];
  const mounts = [];
  for (const item of selected) {
    const image = createKnowledgeImageV5({
      actor: item.actor,
      sequence: 1,
      policy,
      objects: item.docs.map((document) => ({
        kind: 'chunk',
        bytes: encoder.encode(document.text),
        meta: { source: document.source },
      })),
    });
    const parsed = parseCegSource(item.source);
    if (!parsed.ok) {
      throw new Error(
        `${item.id} source ${JSON.stringify(parsed.diagnostics)}`
      );
    }
    const compiled = compileCegSource({
      source: parsed.source,
      image: image.bytes,
    });
    if (!compiled.ok) {
      throw new Error(
        `${item.id} compile ${JSON.stringify(compiled.diagnostics)}`
      );
    }
    mounts.push(
      await writeImageMount(root, item.id, image, policy, compiled.sidecar)
    );
    cases.push({ ...item, image, graph: compiled.sidecar });
  }
  if (ids === undefined) {
    const cortexImage = createKnowledgeImageV5({
      actor: 'cortex-conformance',
      sequence: 1,
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode('The valve inspection passed.'),
          meta: { source: 'a.txt' },
        },
        {
          kind: 'chunk',
          bytes: encoder.encode('The pump was replaced.'),
          meta: { source: 'b.txt' },
        },
      ],
    });
    mounts.push(await writeImageMount(root, 'cortex-v5', cortexImage, policy));
    const notes = createKnowledgeImageV5({
      policy,
      objects: defaultObjects(),
    });
    mounts.push(await writeImageMount(root, 'notes', notes, policy));
    return { mounts, cases, cortexImage };
  }
  return { mounts, cases, cortexImage: null };
}

function flipDigest(digest) {
  return `${digest.slice(0, -1)}${digest.endsWith('0') ? '1' : '0'}`;
}

function withoutDigest(receipt) {
  const body = { ...receipt };
  delete body.recordDigest;
  return body;
}

function stableJson(value) {
  return JSON.stringify(canonicalizeValue(value));
}

function canonicalizeValue(value) {
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = canonicalizeValue(value[key]);
    }
    return sorted;
  }
  return value;
}

test('a reloaded config uses the new grokHome for freshness', async () => {
  const box = await import('../../box/dist/index.js');
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-home-'));
  try {
    const grok = path.join(home, 'grok');
    const skillDir = path.join(grok, 'skills', 'notes');
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, 'SKILL.md'), 'fresh skill note\n');
    const output = path.join(home, 'out');
    const boxConfig = {
      output,
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [path.join(grok, 'skills')] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    await box.buildBox(boxConfig, new Date('2026-11-09T00:00:00.000Z'));
    const raw = JSON.parse(
      await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
    );
    const withoutHome = { ...raw };
    delete withoutHome.grokHome;
    const { client, configPath } = await serveFile(withoutHome, output);
    try {
      const before = await call(client, 'knolo_status', {});
      assert.notEqual(before.isError, true, textOf(before));
      assert.equal(
        Object.hasOwn(before.structuredContent.mounts[0], 'builtAt'),
        false
      );
      assert.equal(
        Object.hasOwn(before.structuredContent.mounts[0], 'stale'),
        false
      );
      await writeFile(configPath, `${JSON.stringify(raw)}\n`);
      await stampFile(configPath, 5_000);
      const after = await call(client, 'knolo_status', {});
      assert.notEqual(after.isError, true, textOf(after));
      assert.equal(
        after.structuredContent.mounts[0].builtAt,
        '2026-11-09T00:00:00.000Z'
      );
      assert.equal(after.structuredContent.mounts[0].stale, false);
      const verified = await call(client, 'knolo_verify', {});
      assert.equal(verified.structuredContent.results[0].valid, true);
      assert.equal(
        verified.structuredContent.results[0].builtAt,
        '2026-11-09T00:00:00.000Z'
      );
      assert.equal(verified.structuredContent.results[0].stale, false);

      const wrongHome = path.join(grok, 'skills');
      await writeFile(
        configPath,
        `${JSON.stringify({ ...raw, grokHome: wrongHome })}\n`
      );
      await stampFile(configPath, 10_000);
      const drifted = await call(client, 'knolo_status', {});
      assert.notEqual(drifted.isError, true, textOf(drifted));
      assert.equal(drifted.structuredContent.mounts[0].stale, true);
      assert.equal(
        drifted.structuredContent.mounts[0].builtAt,
        '2026-11-09T00:00:00.000Z'
      );
    } finally {
      await client.close();
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an absent sibling root stays fresh until a real source changes', async () => {
  const box = await import('../../box/dist/index.js');
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-home-'));
  try {
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    await mkdir(topicDir, { recursive: true });
    const note = path.join(topicDir, 'note.md');
    await writeFile(note, 'BOX_SIBLING_PHRASE\n');
    const output = path.join(home, 'out');
    const boxConfig = {
      output,
      grokHome: grok,
      agents: ['box'],
      autoRebuild: false,
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: {
          roots: [
            path.join(grok, 'memory-v2'),
            path.join(grok, 'missing-memory'),
          ],
        },
        transcripts: { roots: [] },
      },
    };
    await box.buildBox(boxConfig, new Date('2026-11-04T00:00:00.000Z'));
    const raw = JSON.parse(
      await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
    );
    const { client } = await serveFile(raw, output);
    try {
      const status = await call(client, 'knolo_status', {});
      assert.notEqual(status.isError, true, textOf(status));
      const mount = status.structuredContent.mounts.find(
        (item) => item.imageId === 'memory'
      );
      assert.equal(mount.builtAt, '2026-11-04T00:00:00.000Z');
      assert.equal(mount.stale, false);
      const verified = await call(client, 'knolo_verify', {});
      assert.notEqual(verified.isError, true, textOf(verified));
      const result = verified.structuredContent.results.find(
        (item) => item.imageId === 'memory'
      );
      assert.equal(result.valid, true);
      assert.equal(result.builtAt, '2026-11-04T00:00:00.000Z');
      assert.equal(result.stale, false);

      await writeFile(note, 'BOX_SIBLING_PHRASE changed.\n');
      const changed = await call(client, 'knolo_status', {});
      assert.notEqual(changed.isError, true, textOf(changed));
      const drifted = changed.structuredContent.mounts.find(
        (item) => item.imageId === 'memory'
      );
      assert.equal(drifted.stale, true);
      assert.equal(drifted.builtAt, '2026-11-04T00:00:00.000Z');
      const rechecked = await call(client, 'knolo_verify', {});
      assert.notEqual(rechecked.isError, true, textOf(rechecked));
      const recheckedResult = rechecked.structuredContent.results.find(
        (item) => item.imageId === 'memory'
      );
      assert.equal(recheckedResult.stale, true);
      assert.equal(recheckedResult.builtAt, '2026-11-04T00:00:00.000Z');
    } finally {
      await client.close();
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('concurrent calls share one running rebuild hook', async () => {
  const { config, root } = await fixture();
  const marker = path.join(root, 'ran.txt');
  const script = path.join(root, 'slow.mjs');
  await writeFile(
    script,
    `import { appendFile } from 'node:fs/promises';\nawait appendFile(${JSON.stringify(marker)}, 'ran\\n');\nawait new Promise((resolve) => setTimeout(resolve, 400));\n`
  );
  config.autoRebuild = { command: process.execPath, args: [script] };
  const { client } = await serveFile(config, root);
  try {
    const results = await Promise.all([
      call(client, 'knolo_search', { query: 'enterprise refunds', limit: 1 }),
      call(client, 'knolo_search', { query: 'monthly plans', limit: 1 }),
      call(client, 'knolo_status', {}),
    ]);
    for (const result of results) {
      assert.notEqual(result.isError, true, textOf(result));
    }
    assert.equal(await readFile(marker, 'utf8'), 'ran\n');
    const later = await call(client, 'knolo_status', {});
    assert.notEqual(later.isError, true, textOf(later));
    assert.equal(await readFile(marker, 'utf8'), 'ran\nran\n');
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('search and status run a configured rebuild hook', async () => {
  const { config, root } = await fixture();
  const marker = path.join(root, 'ran.txt');
  const script = path.join(root, 'hook.mjs');
  await writeFile(
    script,
    `import { appendFile } from 'node:fs/promises';\nawait appendFile(${JSON.stringify(marker)}, 'ran\\n');\n`
  );
  config.autoRebuild = { command: process.execPath, args: [script] };
  const { client } = await serveFile(config, root);
  try {
    const search = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
      limit: 4,
    });
    assert.notEqual(search.isError, true, textOf(search));
    assert.match(
      search.structuredContent.hits[0].excerpt,
      /Annual enterprise refunds/
    );
    assert.equal(await readFile(marker, 'utf8'), 'ran\n');
    const got = await call(client, 'knolo_get', {
      imageId: 'support-policy',
      objectId: search.structuredContent.hits[0].objectId,
      stateRoot: search.structuredContent.hits[0].stateRoot,
    });
    assert.notEqual(got.isError, true, textOf(got));
    assert.equal(await readFile(marker, 'utf8'), 'ran\n');
    const status = await call(client, 'knolo_status', {});
    assert.notEqual(status.isError, true, textOf(status));
    assert.equal(await readFile(marker, 'utf8'), 'ran\nran\n');
    await writeFile(script, 'process.exit(1);\n');
    const again = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
      limit: 1,
    });
    assert.notEqual(again.isError, true, textOf(again));
    assert.equal(await readFile(marker, 'utf8'), 'ran\nran\n');
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// The hook spawns a copy of itself and both hang, the way npm run or npx
// leave a child behind. A timeout has to kill the whole tree.
test(
  'a hung rebuild hook and the processes it started are killed at its timeout',
  { skip: process.platform === 'win32' },
  async () => {
    const { config, root } = await fixture();
    const script = path.join(root, 'hang.mjs');
    const pidFile = (role) => path.join(root, `${role}.pid`);
    await writeFile(
      script,
      `import { spawn } from 'node:child_process';\nimport { writeFileSync } from 'node:fs';\nconst role = process.argv[2] ?? 'hook';\nwriteFileSync(${JSON.stringify(root)} + '/' + role + '.pid', String(process.pid));\nif (role === 'hook') spawn(process.execPath, [process.argv[1], 'grandchild'], { stdio: 'ignore' });\nsetInterval(() => {}, 1000);\n`
    );
    config.autoRebuild = {
      command: process.execPath,
      args: [script],
      timeoutMs: 1000,
    };
    const { client } = await serveFile(config, root);
    const pids = [];
    try {
      const started = Date.now();
      const search = await call(client, 'knolo_search', {
        query: 'enterprise refunds',
        limit: 1,
      });
      assert.notEqual(search.isError, true, textOf(search));
      assert.match(
        search.structuredContent.hits[0].excerpt,
        /Annual enterprise refunds/
      );
      assert.ok(Date.now() - started < 8000, 'search waited past the timeout');
      for (const role of ['hook', 'grandchild']) {
        pids.push(Number(await readFile(pidFile(role), 'utf8')));
      }
      const deadline = Date.now() + 5000;
      while (pids.some(processAlive) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.equal(processAlive(pids[0]), false, 'the hook is still running');
      assert.equal(processAlive(pids[1]), false, 'its child is still running');
    } finally {
      for (const pid of pids)
        if (processAlive(pid)) process.kill(pid, 'SIGKILL');
      await client.close();
      await rm(root, { recursive: true, force: true });
    }
  }
);

test('rebuild hook timeoutMs is a bounded positive integer', async () => {
  const { config, root } = await fixture();
  try {
    for (const timeoutMs of [0, 1.5, 600_001]) {
      assert.throws(
        () =>
          mcp.parseKnoloMcpConfig({
            ...config,
            autoRebuild: { command: 'node', args: ['x.mjs'], timeoutMs },
          }),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'IMAGE_INVALID' &&
          /autoRebuild\.timeoutMs/.test(error.message)
      );
    }
    const parsed = mcp.parseKnoloMcpConfig({
      ...config,
      autoRebuild: { command: 'node', args: ['x.mjs'], timeoutMs: 600_000 },
    });
    assert.equal(parsed.autoRebuild.timeoutMs, 600_000);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function kiteObjects() {
  return [
    {
      kind: 'chunk',
      bytes: encoder.encode('The security policy forbids contractor access.\n'),
      meta: { source: 'policy.md' },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode(
        'The contractor exception allows restricted access.\n'
      ),
      meta: { source: 'exception.md' },
    },
  ];
}

async function kiteDocs() {
  const base = new URL('../../../examples/kite-policy/', import.meta.url);
  const read = async (name) =>
    JSON.parse(await readFile(new URL(name, base), 'utf8'));
  return {
    contract: await read('contract.json'),
    rules: await read('rules.json'),
    completeness: await read('completeness.json'),
  };
}

test('kite tools evaluate a certificate and fail closed', async () => {
  const docs = await kiteDocs();
  const plain = await fixture();
  const { client: plainClient } = await connected(plain.config);
  try {
    const listed = await plainClient.listTools();
    assert.equal(
      listed.tools.some((tool) => tool.name.startsWith('knolo_kite_')),
      false
    );
  } finally {
    await plainClient.close();
    await rm(plain.root, { recursive: true, force: true });
  }

  const { config, root, imagePath } = await fixture({ objects: kiteObjects() });
  config.mounts[0].kite = {};
  const { client } = await connected(config);
  try {
    const listed = await client.listTools();
    assert.deepEqual(
      listed.tools.map((tool) => tool.name).sort(),
      [...toolNames, 'knolo_kite_evaluate', 'knolo_kite_verify'].sort()
    );
    for (const tool of listed.tools) {
      assert.equal(tool.inputSchema.properties?.agentId, undefined);
    }
    const evaluateTool = listed.tools.find(
      (tool) => tool.name === 'knolo_kite_evaluate'
    );
    assert.match(
      evaluateTool.description,
      /does not describe real-world truth/
    );
    assert.match(evaluateTool.description, /SATISFIED is a KAR word/);
    const verifyTool = listed.tools.find(
      (tool) => tool.name === 'knolo_kite_verify'
    );
    assert.match(verifyTool.description, /does not mean the claim is true/);

    const args = {
      mountId: 'support-policy',
      contract: docs.contract,
      rules: docs.rules,
      completeness: docs.completeness,
      asOf: '2026-11-10',
    };
    const evaluated = await call(client, 'knolo_kite_evaluate', args);
    assert.notEqual(evaluated.isError, true, textOf(evaluated));
    const body = evaluated.structuredContent;
    assert.equal(body.verdict, 'UNDERDETERMINED');
    assert.equal(body.certificate.format, 'knolo-kite-certificate-1');
    assert.match(body.invarianceRoot, /^sha256-[a-f0-9]{64}$/);
    assert.match(body.receiptId, /^er_/);
    const receipt = JSON.parse(
      await readFile(path.join(root, 'audit', `${body.receiptId}.json`), 'utf8')
    );
    assert.equal(receipt.tool, 'knolo_kite_evaluate');
    assert.equal(receipt.graphSha256, null);
    assert.equal(receipt.caller.agentId, 'mcp');
    assert.equal(receipt.outcome.status, 'UNDERDETERMINED');
    assert.equal(receipt.outcome.roots.invarianceRoot, body.invarianceRoot);
    assert.equal(
      JSON.stringify(receipt).includes('knolo-kite-certificate-1'),
      false
    );

    const verified = await call(client, 'knolo_kite_verify', {
      ...args,
      certificate: body.certificate,
    });
    assert.notEqual(verified.isError, true, textOf(verified));
    assert.equal(verified.structuredContent.ok, true);
    assert.equal(
      verified.structuredContent.invarianceRoot,
      body.invarianceRoot
    );

    const tampered = structuredClone(body.certificate);
    tampered.invarianceRoot = `sha256-${'ab'.repeat(32)}`;
    const rejected = await call(client, 'knolo_kite_verify', {
      ...args,
      certificate: tampered,
    });
    assert.notEqual(rejected.isError, true, textOf(rejected));
    assert.equal(rejected.structuredContent.ok, false);
    assert.equal(rejected.structuredContent.code, 'KITE_CERTIFICATE_MISMATCH');

    const raised = await call(client, 'knolo_kite_evaluate', {
      ...args,
      bounds: { maxGraphNodes: 5001 },
    });
    assert.notEqual(raised.isError, true, textOf(raised));
    assert.equal(raised.structuredContent.verdict, 'BOUND_EXCEEDED');
    assert.equal(raised.structuredContent.certificate, null);
    assert.equal(raised.structuredContent.code, 'BOUND_EXCEEDED');
    assert.match(raised.structuredContent.receiptId, /^er_/);

    const unfinished = await call(client, 'knolo_kite_evaluate', {
      ...args,
      changes: {
        format: 'knolo-kite-changes-1',
        changes: [
          { id: 'add-approval', kind: 'amend', obligationId: 'approval' },
          { id: 'drop-policy', kind: 'retract', obligationId: 'policy' },
        ],
      },
      bounds: { maxVariants: 1 },
    });
    assert.notEqual(unfinished.isError, true, textOf(unfinished));
    assert.equal(unfinished.structuredContent.verdict, 'BOUND_EXCEEDED');
    assert.equal(unfinished.structuredContent.certificate, null);

    const huge = {
      ...docs.contract,
      obligations: docs.contract.obligations.map((item) => ({
        ...item,
        term: 'x'.repeat(70000),
      })),
    };
    const oversized = await call(client, 'knolo_kite_evaluate', {
      ...args,
      contract: huge,
    });
    assert.equal(oversized.isError, true);
    assert.match(textOf(oversized), /^QUERY_INVALID: contract exceeds /);

    await writeFile(imagePath, Buffer.from('not the pinned image'));
    const drifted = await call(client, 'knolo_kite_evaluate', args);
    assert.equal(drifted.isError, true);
    assert.match(textOf(drifted), /^IMAGE_INVALID: /);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('KITE evaluation rejects certificates larger than the verification limit', async () => {
  const docs = await kiteDocs();
  const largeObjects = Array.from({ length: 20 }, (_, index) => ({
    ...kiteObjects()[index % 2],
    meta: { source: `${String(index).padStart(2, '0')}-${'x'.repeat(3300)}` },
  }));
  const { config, root } = await fixture({ objects: largeObjects });
  config.mounts[0].kite = {};
  const { client } = await connected(config);
  try {
    const result = await call(client, 'knolo_kite_evaluate', {
      mountId: 'support-policy',
      contract: docs.contract,
      rules: docs.rules,
      completeness: docs.completeness,
      asOf: '2026-11-10',
    });
    assert.equal(result.isError, true);
    assert.match(textOf(result), /^QUERY_INVALID: certificate exceeds /);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('a mount without kite is not a KITE target', async () => {
  const docs = await kiteDocs();
  const opted = await fixture({ objects: kiteObjects() });
  const other = await fixture({ objects: kiteObjects() });
  const config = {
    ...opted.config,
    mounts: [
      { ...opted.config.mounts[0], kite: {} },
      { ...other.config.mounts[0], id: 'plain-policy' },
    ],
  };
  const { client } = await connected(config);
  try {
    const denied = await call(client, 'knolo_kite_evaluate', {
      mountId: 'plain-policy',
      contract: docs.contract,
      rules: docs.rules,
    });
    assert.equal(denied.isError, true);
    assert.equal(
      textOf(denied),
      'IMAGE_UNAVAILABLE: Mount plain-policy has no KITE opt-in.'
    );
  } finally {
    await client.close();
    await rm(opted.root, { recursive: true, force: true });
    await rm(other.root, { recursive: true, force: true });
  }
});

test('mixed-audience mounts restrict status, default verify, and default search to caller-visible mounts', async () => {
  const shared = await fixture({
    agentId: 'helper',
    agents: ['owner', 'helper'],
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Shared policy notes explain annual enterprise refunds.'
        ),
        meta: { namespace: 'shared' },
      },
    ],
  });
  const restricted = await fixture({
    agents: ['owner'],
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Restricted memory holds private-vault-token and enterprise refunds.'
        ),
        meta: { namespace: 'private' },
      },
    ],
  });
  const config = {
    ...shared.config,
    agentId: 'helper',
    mounts: [
      { ...shared.config.mounts[0], id: 'shared-skills' },
      { ...restricted.config.mounts[0], id: 'private-memory' },
    ],
  };
  const { client } = await connected(config);
  try {
    const status = await call(client, 'knolo_status', {});
    assert.notEqual(status.isError, true, textOf(status));
    assert.deepEqual(
      status.structuredContent.mounts.map((mount) => mount.imageId),
      ['shared-skills']
    );

    const verified = await call(client, 'knolo_verify', {});
    assert.notEqual(verified.isError, true, textOf(verified));
    assert.deepEqual(
      verified.structuredContent.results.map((entry) => entry.imageId),
      ['shared-skills']
    );

    const searched = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(searched.isError, true, textOf(searched));
    assert.deepEqual(
      searched.structuredContent.receipts.map((entry) => entry.imageId),
      ['shared-skills']
    );
    assert.equal(searched.structuredContent.hits.length, 1);
    assert.equal(searched.structuredContent.hits[0].imageId, 'shared-skills');

    const privateSearch = await call(client, 'knolo_search', {
      query: 'private-vault-token',
    });
    assert.notEqual(privateSearch.isError, true, textOf(privateSearch));
    assert.equal(privateSearch.structuredContent.hits.length, 0);

    const explicitDenied = await call(client, 'knolo_search', {
      query: 'enterprise',
      imageIds: ['private-memory'],
    });
    assert.equal(explicitDenied.isError, true);
    assert.match(textOf(explicitDenied), /^ACCESS_DENIED: /);

    const explicitVerifyDenied = await call(client, 'knolo_verify', {
      imageId: 'private-memory',
    });
    assert.equal(explicitVerifyDenied.isError, true);
    assert.match(textOf(explicitVerifyDenied), /^ACCESS_DENIED: /);
  } finally {
    await client.close();
    await rm(shared.root, { recursive: true, force: true });
    await rm(restricted.root, { recursive: true, force: true });
  }
});

test('mixed-audience mounts scope KAR graph pinning and KITE tools to caller-visible mounts', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-mixed-kar-'));
  const privateDir = path.join(root, 'private');
  const sharedDir = path.join(root, 'shared');
  await mkdir(privateDir, { recursive: true });
  await mkdir(sharedDir, { recursive: true });
  const docs = await kiteDocs();
  const shared = await fixture({
    agentId: 'helper',
    agents: ['owner', 'helper'],
    objects: kiteObjects(),
  });
  const privateKar = await buildKarWorkspace(privateDir, ['support']);
  const sharedKar = await buildKarWorkspace(sharedDir, ['support']);
  const privateMount = {
    ...privateKar.mounts[0],
    id: 'private-evidence',
    agents: ['owner'],
    kite: {},
  };
  const privateKiteOnlyMount = {
    ...shared.config.mounts[0],
    id: 'private-kite-only',
    agents: ['owner'],
    kite: {},
  };
  const sharedPlainMount = {
    ...shared.config.mounts[0],
    id: 'shared-skills',
    agents: ['owner', 'helper'],
  };
  const sharedKarMount = {
    ...sharedKar.mounts[0],
    id: 'shared-kar',
    agents: ['owner', 'helper'],
    kite: {},
  };

  try {
    const helperKiteHidden = await connected({
      agentId: 'helper',
      auditDir: path.join(root, 'audit-helper-kite-hidden'),
      mounts: [sharedPlainMount, privateKiteOnlyMount],
    });
    try {
      const listed = await helperKiteHidden.client.listTools();
      assert.deepEqual(
        listed.tools.map((tool) => tool.name).sort(),
        [...toolNames].sort()
      );
    } finally {
      await helperKiteHidden.client.close();
    }

    const helperPlainConfig = {
      agentId: 'helper',
      auditDir: path.join(root, 'audit-helper-plain'),
      mounts: [sharedPlainMount, privateMount],
    };
    const helperPlain = await connected(helperPlainConfig);
    try {
      assert.equal(helperPlain.graphs.size, 0);
      const listed = await helperPlain.client.listTools();
      assert.deepEqual(
        listed.tools.map((tool) => tool.name).sort(),
        [...toolNames].sort()
      );
      const search = await call(helperPlain.client, 'knolo_search', {
        query: 'contractor access',
      });
      assert.notEqual(search.isError, true, textOf(search));
      assert.equal(search.structuredContent.hits.length, 2);
    } finally {
      await helperPlain.client.close();
    }

    const ownerConfig = {
      agentId: 'owner',
      auditDir: path.join(root, 'audit-owner'),
      mounts: [sharedPlainMount, privateMount],
    };
    const owner = await connected(ownerConfig);
    try {
      assert.deepEqual([...owner.graphs.keys()], ['private-evidence']);
      const listed = await owner.client.listTools();
      assert.deepEqual(
        listed.tools.map((tool) => tool.name).sort(),
        [
          ...toolNames,
          ...evidenceToolNames,
          'knolo_kite_evaluate',
          'knolo_kite_verify',
        ].sort()
      );
      const evaluated = await call(owner.client, 'knolo_kar_evaluate', {
        mountId: 'private-evidence',
        proposition: privateKar.cases[0].proposition,
        plan: privateKar.cases[0].plan,
      });
      assert.notEqual(evaluated.isError, true, textOf(evaluated));
      assert.equal(evaluated.structuredContent.status, 'SATISFIED');
    } finally {
      await owner.client.close();
    }

    const helperBothAudit = path.join(root, 'audit-helper-both');
    const helperBoth = await connected({
      agentId: 'helper',
      auditDir: helperBothAudit,
      mounts: [sharedKarMount, privateMount],
    });
    try {
      assert.deepEqual([...helperBoth.graphs.keys()], ['shared-kar']);
      const allowed = await call(helperBoth.client, 'knolo_kar_evaluate', {
        mountId: 'shared-kar',
        proposition: sharedKar.cases[0].proposition,
        plan: sharedKar.cases[0].plan,
      });
      assert.notEqual(allowed.isError, true, textOf(allowed));
      assert.equal(allowed.structuredContent.status, 'SATISFIED');

      const receiptsBefore = (await readdir(helperBothAudit)).length;
      const deniedKar = await call(helperBoth.client, 'knolo_kar_evaluate', {
        mountId: 'private-evidence',
        proposition: privateKar.cases[0].proposition,
        plan: privateKar.cases[0].plan,
      });
      assert.equal(deniedKar.isError, true);
      assert.match(textOf(deniedKar), /^ACCESS_DENIED: /);

      const deniedCortex = await call(
        helperBoth.client,
        'knolo_cortex_verify',
        {
          mountId: 'private-evidence',
          answer: {},
        }
      );
      assert.equal(deniedCortex.isError, true);
      assert.match(textOf(deniedCortex), /^ACCESS_DENIED: /);

      const deniedKite = await call(helperBoth.client, 'knolo_kite_evaluate', {
        mountId: 'private-evidence',
        contract: docs.contract,
        rules: docs.rules,
      });
      assert.equal(deniedKite.isError, true);
      assert.match(textOf(deniedKite), /^ACCESS_DENIED: /);

      assert.equal((await readdir(helperBothAudit)).length, receiptsBefore);
    } finally {
      await helperBoth.client.close();
    }

    const unlistedConfigPath = path.join(root, 'unlisted-kar.json');
    await writeFile(
      unlistedConfigPath,
      `${JSON.stringify({
        agentId: 'outsider',
        auditDir: path.join(root, 'audit-outsider'),
        mounts: [privateMount],
      })}\n`
    );
    const failed = await runUntilExit([
      binPath,
      '--config',
      unlistedConfigPath,
    ]);
    assert.equal(failed.stdout, '');
    assert.notEqual(failed.code, 0);
    assert.match(failed.stderr, /IMAGE_INVALID/);
    assert.match(
      failed.stderr,
      /agentId outsider is not listed in any mount's agents array/
    );
    assert.doesNotMatch(failed.stderr, /private-evidence/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(shared.root, { recursive: true, force: true });
  }
});

test('live refresh ignores hidden KAR graph drift and pins newly granted KAR graphs fail-closed', async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-mcp-mixed-refresh-')
  );
  const privateDir = path.join(root, 'private');
  await mkdir(privateDir, { recursive: true });
  const shared = await fixture({
    agentId: 'helper',
    agents: ['owner', 'helper'],
  });
  const privateKar = await buildKarWorkspace(privateDir, ['support']);
  const sharedMount = {
    ...shared.config.mounts[0],
    id: 'shared-skills',
    agents: ['owner', 'helper'],
  };
  const privateMount = {
    ...privateKar.mounts[0],
    id: 'private-kar',
    agents: ['owner'],
  };
  const config = {
    agentId: 'helper',
    auditDir: path.join(root, 'audit'),
    mounts: [sharedMount, privateMount],
  };
  const { client, configPath, graphs } = await serveFile(config, root);
  try {
    assert.equal(graphs.size, 0);
    const first = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(first.isError, true, textOf(first));
    assert.equal(first.structuredContent.hits.length, 1);

    // Corrupting a hidden mount's KAR graph must not break or leak to helper.
    const graphPath = privateMount.kar.graphPath;
    const originalGraph = await readFile(graphPath);
    await writeFile(graphPath, Buffer.from('{}\n'));
    await stampFile(graphPath, 5_000);
    const stillWorking = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(stillWorking.isError, true, textOf(stillWorking));
    assert.equal(stillWorking.structuredContent.hits.length, 1);

    // Reloading config while private-kar remains owner-only must still succeed
    // and must keep the startup agentId even if config.agentId changes.
    await writeFile(
      configPath,
      `${JSON.stringify({ ...config, agentId: 'owner' })}\n`
    );
    await stampFile(configPath, 10_000);
    const afterConfigEdit = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.notEqual(afterConfigEdit.isError, true, textOf(afterConfigEdit));
    assert.equal(graphs.size, 0);

    // Granting helper access to private-kar while its graph is tampered must
    // fail closed on reload and leave the previous mounts intact.
    const grantedConfig = {
      ...config,
      mounts: [sharedMount, { ...privateMount, agents: ['owner', 'helper'] }],
    };
    await writeFile(configPath, `${JSON.stringify(grantedConfig)}\n`);
    await stampFile(configPath, 15_000);
    const tamperedGrant = await call(client, 'knolo_search', {
      query: 'enterprise refunds',
    });
    assert.equal(tamperedGrant.isError, true);
    assert.match(
      textOf(tamperedGrant),
      /^IMAGE_INVALID: KAR graph for private-kar does not match its SHA-256 pin\./
    );
    assert.equal(graphs.size, 0);

    // Restoring the pinned graph allows the newly visible mount and graph to load.
    await writeFile(graphPath, originalGraph);
    await stampFile(graphPath, 20_000);
    const restoredGrant = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(restoredGrant.isError, true, textOf(restoredGrant));
    assert.equal(restoredGrant.structuredContent.hits.length, 1);
    assert.deepEqual([...graphs.keys()], ['private-kar']);

    // Revoking helper from private-kar evicts its pinned graph on reload.
    await writeFile(configPath, `${JSON.stringify(config)}\n`);
    await stampFile(configPath, 25_000);
    const revoked = await call(client, 'knolo_status', {});
    assert.notEqual(revoked.isError, true, textOf(revoked));
    assert.deepEqual(
      revoked.structuredContent.mounts.map((mount) => mount.imageId),
      ['shared-skills']
    );
    assert.equal(graphs.size, 0);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
    await rm(shared.root, { recursive: true, force: true });
  }
});

test('same-size same-mtime atomic replacement of image, policy, config, and KAR graph fails closed', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-inode-swap-'));
  const workspace = await buildKarWorkspace(root, ['support']);
  const support = workspace.cases[0];
  const mount = workspace.mounts[0];
  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: workspace.mounts,
  };
  const fixedTime = new Date(1_700_000_000_000);
  await Promise.all([
    utimes(mount.path, fixedTime, fixedTime),
    utimes(mount.policyPath, fixedTime, fixedTime),
    utimes(mount.kar.graphPath, fixedTime, fixedTime),
  ]);
  const { client, configPath } = await serveFile(config, root);
  await utimes(configPath, fixedTime, fixedTime);
  // Trigger one reload so loaded.config records fixedTime exactly.
  const seeded = await call(client, 'knolo_status', {});
  assert.notEqual(seeded.isError, true, textOf(seeded));
  const atomicReplaceSameMtime = async (filePath, bytes, origStat) => {
    const tmpPath = `${filePath}.swap`;
    await writeFile(tmpPath, bytes);
    await utimes(tmpPath, fixedTime, fixedTime);
    await rename(tmpPath, filePath);
    const after = await stat(filePath, { bigint: true });
    assert.equal(after.size, origStat.size);
    assert.equal(after.mtimeNs, origStat.mtimeNs);
  };
  try {
    const initial = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(initial.isError, true, textOf(initial));

    // 1. Tamper image via atomic rename with identical size and mtime.
    const origImage = await readFile(mount.path);
    const origImageStat = await stat(mount.path, { bigint: true });
    const badImage = Buffer.from(origImage);
    badImage[badImage.length - 1] ^= 0xff;
    await atomicReplaceSameMtime(mount.path, badImage, origImageStat);
    const tamperedImage = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.equal(tamperedImage.isError, true);
    assert.match(
      textOf(tamperedImage),
      /^IMAGE_INVALID: Image support does not match its SHA-256 pin\./
    );
    await atomicReplaceSameMtime(mount.path, origImage, origImageStat);
    const restoredImage = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(restoredImage.isError, true, textOf(restoredImage));

    // 2. Tamper policy via atomic rename with identical size and mtime.
    const origPolicy = await readFile(mount.policyPath, 'utf8');
    const origPolicyStat = await stat(mount.policyPath, { bigint: true });
    const badPolicy = Buffer.from(origPolicy.replace('allow', 'deny!'), 'utf8');
    await atomicReplaceSameMtime(mount.policyPath, badPolicy, origPolicyStat);
    const tamperedPolicy = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.equal(tamperedPolicy.isError, true);
    assert.match(
      textOf(tamperedPolicy),
      /^IMAGE_INVALID: Policy for image support is invalid:/
    );
    await atomicReplaceSameMtime(
      mount.policyPath,
      Buffer.from(origPolicy, 'utf8'),
      origPolicyStat
    );
    const restoredPolicy = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(restoredPolicy.isError, true, textOf(restoredPolicy));

    // 3. Tamper KAR graph via atomic rename with identical size and mtime.
    const origGraph = await readFile(mount.kar.graphPath);
    const origGraphStat = await stat(mount.kar.graphPath, { bigint: true });
    const badGraph = Buffer.from(origGraph);
    badGraph[badGraph.length - 1] ^= 0xff;
    await atomicReplaceSameMtime(mount.kar.graphPath, badGraph, origGraphStat);
    const tamperedGraph = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.equal(tamperedGraph.isError, true);
    assert.match(
      textOf(tamperedGraph),
      /^IMAGE_INVALID: KAR graph for support does not match its SHA-256 pin\./
    );
    await atomicReplaceSameMtime(mount.kar.graphPath, origGraph, origGraphStat);
    const restoredGraph = await call(client, 'knolo_kar_evaluate', {
      mountId: 'support',
      proposition: support.proposition,
      plan: support.plan,
    });
    assert.notEqual(restoredGraph.isError, true, textOf(restoredGraph));

    // 4. Replace config via atomic rename with identical size and mtime.
    const origConfigText = await readFile(configPath, 'utf8');
    const origConfigStat = await stat(configPath, { bigint: true });
    const badSha = `${mount.sha256[0] === '0' ? '1' : '0'}${mount.sha256.slice(1)}`;
    const badConfigText = origConfigText.replace(mount.sha256, badSha);
    await atomicReplaceSameMtime(
      configPath,
      Buffer.from(badConfigText, 'utf8'),
      origConfigStat
    );
    const tamperedConfig = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.equal(tamperedConfig.isError, true);
    assert.match(
      textOf(tamperedConfig),
      /^IMAGE_INVALID: Image support does not match its SHA-256 pin\./
    );
    await atomicReplaceSameMtime(
      configPath,
      Buffer.from(origConfigText, 'utf8'),
      origConfigStat
    );
    const restoredConfig = await call(client, 'knolo_search', {
      query: 'customer cancel',
    });
    assert.notEqual(restoredConfig.isError, true, textOf(restoredConfig));
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('refresh fails before mutating service when configPath disappears after loadConfig', async () => {
  const [{ createImageRefresh }, { knoloPluginConfig, parseKnoloMcpConfig }] =
    await Promise.all([
      import('../dist/refresh.js'),
      import('../dist/config.js'),
    ]);
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-atomic-stat-'));
  try {
    const workspace = await buildKarWorkspace(root, ['support']);
    const support = workspace.cases[0];
    const v1Config = parseKnoloMcpConfig({
      agentId: 'mcp',
      auditDir: path.join(root, 'audit'),
      mounts: workspace.mounts,
    });
    const v2 = imageWith(['Quarterly hardware rebates are posted on Fridays.']);
    const v2Path = path.join(root, 'v2.v5');
    await writeFile(v2Path, v2.bytes);
    const v2Config = parseKnoloMcpConfig({
      agentId: 'mcp',
      auditDir: path.join(root, 'audit'),
      mounts: [
        {
          id: 'support',
          path: v2Path,
          sha256: hash(v2.bytes),
          stateRoot: v2.stateRoot,
          policyPath: workspace.mounts[0].policyPath,
          agents: ['mcp'],
          principal: 'mcp:reader',
        },
      ],
    });
    const configPath = path.join(root, 'knolo-mcp.json');
    await writeFile(configPath, `${JSON.stringify(v1Config)}\n`);
    const pluginConfig = knoloPluginConfig(v1Config);
    const service = await KnoloOpenClawService.create(pluginConfig);
    const graphs = new Map([
      [
        'support',
        {
          mountId: 'support',
          graph: {},
          graphSha256: workspace.mounts[0].kar.graphSha256,
          session: null,
        },
      ],
    ]);
    const refresh = await createImageRefresh({
      configPath,
      agentId: 'mcp',
      loadConfig: async () => v2Config,
      service,
      graphs,
      pluginConfig,
      graphPaths: [workspace.mounts[0].kar.graphPath],
    });

    // Simulate configPath disappearing around the reload: refresh must fail
    // closed without mutating service mounts or leaving graphs out of sync.
    await unlink(configPath);
    await assert.rejects(
      () => refresh(),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_UNAVAILABLE'
    );
    const status = service.status({ agentId: 'mcp' });
    assert.equal(status[0].stateRoot, support.image.stateRoot);
    assert.equal(graphs.has('support'), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
