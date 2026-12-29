import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { KnoloOpenClawService } from '@knolo/tools';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { knoloPluginConfig, loadKnoloMcpConfigFile } from '../dist/config.js';
import { openKnoloMcp } from '../dist/index.js';
import { createImageRefresh } from '../dist/refresh.js';

const encoder = new TextEncoder();
const FIXED_MTIME = new Date(1_700_000_000_000);

const supportKarSource = `format: ceg-source-1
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

const supportKarPlan = {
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
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function defaultPolicy() {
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

function buildImage(text, policy = defaultPolicy()) {
  return createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { namespace: 'support' },
      },
    ],
  });
}

async function writeFixedFile(filePath, data) {
  await writeFile(filePath, data);
  await utimes(filePath, FIXED_MTIME, FIXED_MTIME);
}

async function createFixture(
  root,
  text = 'Annual enterprise refunds are available within 30 days.'
) {
  const policy = defaultPolicy();
  const image = buildImage(text, policy);
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  const configPath = path.join(root, 'knolo-mcp.json');
  await mkdir(auditDir, { recursive: true });
  await writeFixedFile(imagePath, image.bytes);
  await writeFixedFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  const config = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFixedFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { config, configPath, image, imagePath, policyPath, auditDir };
}

async function connectFileServer(configPath) {
  const opened = await openKnoloMcp(configPath);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: 'refresh-identity-test',
    version: '1.0.0',
  });
  await Promise.all([
    opened.server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return { client, opened };
}

function textOf(result) {
  return result.content
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n');
}

async function atomicSwapPreservingMtime(targetPath, nextBytes) {
  const before = await stat(targetPath, { bigint: true });
  const tempPath = `${targetPath}.swap-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await writeFixedFile(tempPath, nextBytes);
  await rename(tempPath, targetPath);
  const after = await stat(targetPath, { bigint: true });
  assert.equal(after.size, before.size);
  assert.equal(after.mtimeNs, before.mtimeNs);
}

test('live refresh detects an atomically replaced image with identical size and mtime', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-refresh-img-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const { configPath, image, imagePath } = await createFixture(root);
  const { client } = await connectFileServer(configPath);
  t.after(() => client.close());

  const first = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.notEqual(first.isError, true, textOf(first));
  assert.match(
    first.structuredContent.hits[0].excerpt,
    /Annual enterprise refunds/
  );

  const tampered = Buffer.from(image.bytes);
  tampered[tampered.length - 1] ^= 0xff;
  await atomicSwapPreservingMtime(imagePath, tampered);

  const blocked = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.equal(
    blocked.isError,
    true,
    'tampered same-size same-mtime image must fail closed'
  );
  assert.match(textOf(blocked), /^IMAGE_INVALID:/);
  assert.doesNotMatch(textOf(blocked), /Annual enterprise refunds/);

  await atomicSwapPreservingMtime(imagePath, image.bytes);
  const recovered = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.notEqual(recovered.isError, true, textOf(recovered));
  assert.match(
    recovered.structuredContent.hits[0].excerpt,
    /Annual enterprise refunds/
  );
});

test('live refresh detects an in-place tampered image whose mtime was restored via utimes', async (t) => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-mcp-refresh-ctime-')
  );
  t.after(() => rm(root, { recursive: true, force: true }));

  const { configPath, image, imagePath } = await createFixture(root);
  const { client } = await connectFileServer(configPath);
  t.after(() => client.close());

  const first = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.notEqual(first.isError, true, textOf(first));

  const before = await stat(imagePath, { bigint: true });
  const tampered = Buffer.from(image.bytes);
  tampered[tampered.length - 1] ^= 0xff;
  await writeFixedFile(imagePath, tampered);
  const after = await stat(imagePath, { bigint: true });
  assert.equal(after.size, before.size);
  assert.equal(after.mtimeNs, before.mtimeNs);

  if (after.ctimeNs === before.ctimeNs && after.ino === before.ino) {
    t.skip(
      'filesystem does not update ctime on in-place overwrite plus utimes'
    );
    return;
  }

  const blocked = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.equal(
    blocked.isError,
    true,
    'in-place tampered image with restored mtime must fail closed'
  );
  assert.match(textOf(blocked), /^IMAGE_INVALID:/);
});

test('live refresh detects an atomically replaced policy file with identical size and mtime', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-refresh-pol-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const { configPath, policyPath } = await createFixture(root);
  const { client } = await connectFileServer(configPath);
  t.after(() => client.close());

  const first = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.notEqual(first.isError, true, textOf(first));

  const originalPolicy = await readFile(policyPath, 'utf8');
  const tamperedPolicy = originalPolicy.replace('"allow"', '"deny "');
  assert.notEqual(tamperedPolicy, originalPolicy);
  await atomicSwapPreservingMtime(
    policyPath,
    Buffer.from(tamperedPolicy, 'utf8')
  );

  const blocked = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds' },
  });
  assert.equal(
    blocked.isError,
    true,
    'tampered same-size same-mtime policy must fail closed'
  );
  assert.match(textOf(blocked), /^IMAGE_INVALID:/);
});

test('live refresh detects an atomically replaced config with identical size and mtime', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-refresh-cfg-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const policy = defaultPolicy();
  const imageA = buildImage(
    'Alpha warranty window stays open for 30 days.',
    policy
  );
  const imageB = buildImage(
    'Bravo warranty window stays open for 90 days.',
    policy
  );
  const imagePathA = path.join(root, 'pack-a.v5');
  const imagePathB = path.join(root, 'pack-b.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  const configPath = path.join(root, 'knolo-mcp.json');
  await mkdir(auditDir, { recursive: true });
  await writeFixedFile(imagePathA, imageA.bytes);
  await writeFixedFile(imagePathB, imageB.bytes);
  await writeFixedFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);

  const configA = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support',
        path: imagePathA,
        sha256: sha256(imageA.bytes),
        stateRoot: imageA.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
  const configB = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support',
        path: imagePathB,
        sha256: sha256(imageB.bytes),
        stateRoot: imageB.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
  const jsonA = `${JSON.stringify(configA, null, 2)}\n`;
  const jsonB = `${JSON.stringify(configB, null, 2)}\n`;
  assert.equal(
    Buffer.byteLength(jsonA, 'utf8'),
    Buffer.byteLength(jsonB, 'utf8')
  );
  await writeFixedFile(configPath, jsonA);

  const { client } = await connectFileServer(configPath);
  t.after(() => client.close());

  const first = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'warranty window' },
  });
  assert.notEqual(first.isError, true, textOf(first));
  assert.match(first.structuredContent.hits[0].excerpt, /Alpha warranty/);

  await atomicSwapPreservingMtime(configPath, Buffer.from(jsonB, 'utf8'));

  const second = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'warranty window' },
  });
  assert.notEqual(second.isError, true, textOf(second));
  assert.match(second.structuredContent.hits[0].excerpt, /Bravo warranty/);
});

test('live refresh detects an atomically replaced KAR graph with identical size and mtime', async (t) => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-mcp-refresh-kar-id-')
  );
  t.after(() => rm(root, { recursive: true, force: true }));

  const policy = defaultPolicy();
  const image = createKnowledgeImageV5({
    actor: 'kar-v1-support',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The customer may cancel. This sentence is evidence for the plan.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(supportKarSource);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);

  const imagePath = path.join(root, 'kar.v5');
  const policyPath = path.join(root, 'policy.json');
  const graphPath = path.join(root, 'support.kar.json');
  const auditDir = path.join(root, 'audit');
  const configPath = path.join(root, 'knolo-mcp.json');
  await mkdir(auditDir, { recursive: true });
  await writeFixedFile(imagePath, image.bytes);
  await writeFixedFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFixedFile(graphPath, graphBytes);

  const config = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kar: {
          graphPath,
          graphSha256: sha256(graphBytes),
        },
      },
    ],
  };
  await writeFixedFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const { client } = await connectFileServer(configPath);
  t.after(() => client.close());

  const first = await client.callTool({
    name: 'knolo_kar_evaluate',
    arguments: {
      mountId: 'support',
      proposition: 'What evidence supports cancellation?',
      plan: supportKarPlan,
    },
  });
  assert.notEqual(first.isError, true, textOf(first));

  const tamperedGraph = Buffer.from(graphBytes);
  tamperedGraph[tamperedGraph.length - 1] ^= 0xff;
  await atomicSwapPreservingMtime(graphPath, tamperedGraph);

  const blocked = await client.callTool({
    name: 'knolo_kar_evaluate',
    arguments: {
      mountId: 'support',
      proposition: 'What evidence supports cancellation?',
      plan: supportKarPlan,
    },
  });
  assert.equal(
    blocked.isError,
    true,
    'tampered same-size same-mtime KAR graph must fail closed'
  );
  assert.match(
    textOf(blocked),
    /^IMAGE_INVALID: KAR graph for support does not match its SHA-256 pin\./
  );
});

test('createImageRefresh skips reload when files are unchanged', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-refresh-noop-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const { configPath } = await createFixture(root);
  const config = await loadKnoloMcpConfigFile(configPath);
  const pluginConfig = knoloPluginConfig(config);
  const service = await KnoloOpenClawService.create(pluginConfig);

  let loadCalls = 0;
  const refresh = await createImageRefresh({
    configPath,
    agentId: config.agentId,
    loadConfig: async () => {
      loadCalls += 1;
      return loadKnoloMcpConfigFile(configPath);
    },
    service,
    graphs: new Map(),
    pluginConfig,
    graphPaths: [],
  });

  await refresh();
  await refresh();
  assert.equal(
    loadCalls,
    0,
    'unchanged files should not trigger config reloads'
  );
});
