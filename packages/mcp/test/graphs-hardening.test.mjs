import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createFixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-graphs-'));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'agent:mcp',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'agent:mcp',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    actor: 'mcp-graphs-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha fact'),
        meta: { source: 'docs/a.md', namespace: 'legal' },
      },
    ],
  });
  const imagePath = path.join(dir, 'docs.v5');
  const policyPath = path.join(dir, 'policy.json');
  writeFileSync(imagePath, image.bytes);
  writeFileSync(policyPath, JSON.stringify(policy), 'utf8');

  const parsed = parseCegSource(
    [
      'format: ceg-source-1',
      'concepts:',
      '  contract:',
      '    label: Contract',
      '  cancel:',
      '    label: Cancel',
      'relations:',
      '  - from: contract',
      '    type: prohibits',
      '    to: cancel',
      'evidence:',
      '  clause:',
      '    source: docs/a.md',
      '    namespace: legal',
      'bindings:',
      '  - concept: cancel',
      '    evidence: clause',
      '    requirements:',
      '      - cancel-barred',
      '    authority: 80',
      '    validFrom: 2026-01-01',
      'requirements:',
      '  - cancel-barred',
    ].join('\n')
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const validGraphBytes = Buffer.from(JSON.stringify(compiled.sidecar), 'utf8');

  const service = await KnoloOpenClawService.create({
    auditDir: path.join(dir, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'agent:mcp',
      },
    ],
  });

  return { dir, image, imagePath, policyPath, validGraphBytes, service };
}

test('pinConfiguredGraphs rejects oversized KAR graphs and invalid UTF-8 while accepting UTF-8 BOM graphs', async (t) => {
  const fx = await createFixture();
  t.after(() => rmSync(fx.dir, { recursive: true, force: true }));

  const makeConfig = (graphPath, graphSha256, maxImageBytes = 1024 * 1024) => ({
    agentId: 'mcp',
    maxImageBytes,
    mounts: [
      {
        id: 'docs',
        path: fx.imagePath,
        sha256: sha256(fx.image.bytes),
        stateRoot: fx.image.stateRoot,
        policyPath: fx.policyPath,
        agents: ['mcp'],
        principal: 'agent:mcp',
        kar: { graphPath, graphSha256 },
      },
    ],
  });

  // 1. Oversized graph rejected before readFile via stat()
  const bigPath = path.join(fx.dir, 'big.kar.json');
  const bigBytes = Buffer.alloc(1024, 0x20);
  writeFileSync(bigPath, bigBytes);
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        makeConfig(bigPath, sha256(bigBytes), 128),
        fx.service
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /exceeds the maximum size limit/.test(err.message)
  );

  // 2. Invalid UTF-8 rejected fatally
  const badUtf8Path = path.join(fx.dir, 'bad-utf8.kar.json');
  const badUtf8Bytes = Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d]);
  writeFileSync(badUtf8Path, badUtf8Bytes);
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        makeConfig(badUtf8Path, sha256(badUtf8Bytes)),
        fx.service
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /not valid UTF-8 JSON/.test(err.message)
  );

  // 3. Valid UTF-8 with BOM still pins cleanly
  const bomPath = path.join(fx.dir, 'bom.kar.json');
  const bomBytes = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    fx.validGraphBytes,
  ]);
  writeFileSync(bomPath, bomBytes);
  const pinned = await pinConfiguredGraphs(
    makeConfig(bomPath, sha256(bomBytes)),
    fx.service
  );
  assert.equal(pinned.has('docs'), true);
});
