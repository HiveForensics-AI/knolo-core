import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import {
  MAX_MASTRA_CONFIG_BYTES,
  knoloPluginConfig,
  loadKnoloMastraConfigFile,
  parseKnoloMastraConfig,
} from '../dist/config.js';
import { bindsGraph, questionOf, verifyEvidence } from '../dist/evidence.js';
import { pinConfiguredGraphs } from '../dist/graphs.js';

const HASH = 'a'.repeat(64);
const ROOT = `sha256-${HASH}`;

function validConfig(root, overrides = {}) {
  return {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: path.join(root, 'docs.v5'),
        sha256: HASH,
        stateRoot: ROOT,
        policyPath: path.join(root, 'policy.json'),
        agents: ['mcp'],
        principal: 'reader',
      },
    ],
    ...overrides,
  };
}

test('parseKnoloMastraConfig rejects dot-segment identifiers and duplicate mount IDs', () => {
  const root = path.resolve(os.tmpdir(), 'knolo-mastra-test');

  for (const badId of ['.', '..']) {
    assert.throws(
      () => parseKnoloMastraConfig(validConfig(root, { agentId: badId })),
      /Identifier must not be/
    );
    const badMount = validConfig(root);
    badMount.mounts[0].id = badId;
    assert.throws(
      () => parseKnoloMastraConfig(badMount),
      /Identifier must not be/
    );
    const badAgents = validConfig(root);
    badAgents.mounts[0].agents = [badId];
    assert.throws(
      () => parseKnoloMastraConfig(badAgents),
      /Identifier must not be/
    );
  }

  const dup = validConfig(root);
  dup.mounts.push({ ...dup.mounts[0] });
  assert.throws(() => parseKnoloMastraConfig(dup), /Duplicate mount id: docs/);

  const ok = parseKnoloMastraConfig(validConfig(root));
  assert.equal(ok.agentId, 'mcp');
  assert.equal(ok.mounts[0].id, 'docs');
});

test('loadKnoloMastraConfigFile fails closed on invalid UTF-8, directories, and oversized files', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-utf8-'));
  try {
    const file = path.join(dir, 'knolo.json');
    await writeFile(file, Buffer.from([0x7b, 0xff, 0x7d]));
    await assert.rejects(
      () => loadKnoloMastraConfigFile(file),
      /not valid UTF-8/
    );

    const sub = path.join(dir, 'dir-config');
    await mkdir(sub);
    await assert.rejects(() => loadKnoloMastraConfigFile(sub), /regular file/);

    const bigFile = path.join(dir, 'big.json');
    await writeFile(bigFile, Buffer.alloc(MAX_MASTRA_CONFIG_BYTES + 1, 0x20));
    await assert.rejects(() => loadKnoloMastraConfigFile(bigFile), /exceeds/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pinConfiguredGraphs enforces regular-file, maxImageBytes, fatal UTF-8, and JSON object checks', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-graph-'));
  try {
    const policy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'reader',
          kind: 'chunk',
        },
      ],
    };
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode('hello'),
          meta: { namespace: 'support' },
        },
      ],
    });
    const imagePath = path.join(dir, 'docs.v5');
    const policyPath = path.join(dir, 'policy.json');
    const badUtf8GraphPath = path.join(dir, 'bad-utf8.kar.json');
    const arrayGraphPath = path.join(dir, 'array.kar.json');
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, JSON.stringify(policy));

    const badUtf8Bytes = Buffer.from([
      0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d,
    ]);
    await writeFile(badUtf8GraphPath, badUtf8Bytes);
    const badUtf8Hash = createHash('sha256').update(badUtf8Bytes).digest('hex');

    const cfgUtf8 = parseKnoloMastraConfig({
      agentId: 'mcp',
      auditDir: path.join(dir, 'audit'),
      mounts: [
        {
          id: 'docs',
          path: imagePath,
          sha256: createHash('sha256').update(image.bytes).digest('hex'),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['mcp'],
          principal: 'reader',
          kar: { graphPath: badUtf8GraphPath, graphSha256: badUtf8Hash },
        },
      ],
    });
    const svc = await KnoloOpenClawService.create(knoloPluginConfig(cfgUtf8));
    await assert.rejects(
      () => pinConfiguredGraphs(cfgUtf8, svc),
      /is not valid UTF-8/
    );

    const arrayBytes = Buffer.from('[]', 'utf8');
    await writeFile(arrayGraphPath, arrayBytes);
    const arrayHash = createHash('sha256').update(arrayBytes).digest('hex');
    const cfgArray = {
      ...cfgUtf8,
      mounts: [
        {
          ...cfgUtf8.mounts[0],
          kar: { graphPath: arrayGraphPath, graphSha256: arrayHash },
        },
      ],
    };
    await assert.rejects(
      () => pinConfiguredGraphs(cfgArray, svc),
      /must be a JSON object/
    );

    const cfgTinyCap = {
      ...cfgUtf8,
      maxImageBytes: 4,
      mounts: [
        {
          ...cfgUtf8.mounts[0],
          kar: { graphPath: badUtf8GraphPath, graphSha256: badUtf8Hash },
        },
      ],
    };
    await assert.rejects(
      () => pinConfiguredGraphs(cfgTinyCap, svc),
      /exceeds 4 bytes/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('evidence helpers ignore inherited prototype fields and reject non-object verify payloads', async () => {
  const protoCarrier = Object.create({
    question: 'inherited-question',
    karEvaluations: [{ id: 'inherited' }],
    image: { knowledgeRoot: 'sha256-' + 'b'.repeat(64) },
  });
  assert.equal(questionOf(protoCarrier, undefined), '');
  assert.equal(
    questionOf({ question: 'own-question' }, undefined),
    'own-question'
  );
  assert.equal(bindsGraph(protoCarrier), false);
  assert.equal(bindsGraph({ image: [] }), false);
  assert.equal(
    bindsGraph({ image: Object.create({ knowledgeRoot: 'sha256-1' }) }),
    false
  );
  assert.equal(
    bindsGraph({ image: { knowledgeRoot: 'sha256-' + 'b'.repeat(64) } }),
    true
  );

  await assert.rejects(
    () =>
      verifyEvidence({
        service: {},
        graphs: new Map(),
        caller: { agentId: 'mcp' },
        mountId: 'docs',
        proposition: 'p',
        plan: {},
        result: [],
      }),
    /must be a JSON object/
  );
});
