import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { parseKnoloMcpConfig } from '../dist/config.js';
import { pinConfiguredGraphs } from '../dist/graphs.js';
import { bindsGraph, questionOf } from '../dist/kar-tools.js';

test('pinConfiguredGraphs enforces regular-file, maxImageBytes, fatal UTF-8, and JSON object checks', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-graph-'));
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
    const dirGraphPath = path.join(dir, 'dir.kar.json');
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, JSON.stringify(policy));
    await mkdir(dirGraphPath);

    const badUtf8Bytes = Buffer.from([
      0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d,
    ]);
    await writeFile(badUtf8GraphPath, badUtf8Bytes);
    const badUtf8Hash = createHash('sha256').update(badUtf8Bytes).digest('hex');

    const baseConfig = {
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
    };
    const cfgUtf8 = parseKnoloMcpConfig(baseConfig);
    const svc = await KnoloOpenClawService.create({
      mounts: cfgUtf8.mounts.map((m) => ({
        id: m.id,
        path: m.path,
        sha256: m.sha256,
        stateRoot: m.stateRoot,
        policyPath: m.policyPath,
        agents: m.agents,
        principal: m.principal,
      })),
      auditDir: cfgUtf8.auditDir,
    });

    await assert.rejects(
      () => pinConfiguredGraphs(cfgUtf8, svc),
      /is not valid UTF-8/
    );

    const cfgDir = parseKnoloMcpConfig({
      ...baseConfig,
      mounts: [
        {
          ...baseConfig.mounts[0],
          kar: { graphPath: dirGraphPath, graphSha256: badUtf8Hash },
        },
      ],
    });
    await assert.rejects(
      () => pinConfiguredGraphs(cfgDir, svc),
      /regular file/
    );

    const arrayBytes = Buffer.from('[]', 'utf8');
    await writeFile(arrayGraphPath, arrayBytes);
    const arrayHash = createHash('sha256').update(arrayBytes).digest('hex');
    const cfgArray = parseKnoloMcpConfig({
      ...baseConfig,
      mounts: [
        {
          ...baseConfig.mounts[0],
          kar: { graphPath: arrayGraphPath, graphSha256: arrayHash },
        },
      ],
    });
    await assert.rejects(
      () => pinConfiguredGraphs(cfgArray, svc),
      /must be a JSON object/
    );

    const cfgTinyCap = parseKnoloMcpConfig({
      ...baseConfig,
      maxImageBytes: 4,
    });
    await assert.rejects(
      () => pinConfiguredGraphs(cfgTinyCap, svc),
      /exceeds 4 bytes/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('KAR/Cortex helpers ignore inherited prototype properties', () => {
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
});
