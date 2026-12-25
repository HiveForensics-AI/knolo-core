import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createKnoloAdapter } from '../runtime.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const glamaDir = path.join(repoRoot, 'examples', 'glama');
const demoImage = path.join(glamaDir, 'demo.v5');
const demoPolicy = path.join(glamaDir, 'policy.json');
const verificationDir = path.join(repoRoot, 'examples', 'windows-node-ci-pack', 'verification');
const skillsImage = path.join(verificationDir, 'skills.v5');
const skillsReceipt = path.join(verificationDir, 'search.receipt.json');
const DEMO_SHA256 = '69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558';
const DEMO_STATE_ROOT = 'sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e';
const SKILLS_SHA256 = '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501';
const SKILLS_STATE_ROOT = 'sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c';

async function fixtureConfig() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'dsh-knolo-test-'));
  const auditDir = path.join(tempDir, 'audit');
  await mkdir(auditDir);
  const configPath = path.join(tempDir, 'knolo-mcp.json');
  await writeFile(configPath, JSON.stringify({
    agentId: 'dsh-test',
    sessionId: 'dsh-knolo-test-session',
    auditDir,
    mounts: [{
      id: 'glama-demo',
      path: demoImage,
      sha256: DEMO_SHA256,
      stateRoot: DEMO_STATE_ROOT,
      policyPath: demoPolicy,
      agents: ['dsh-test'],
      principal: 'mcp:reader',
    }],
  }, null, 2));
  return { tempDir, configPath };
}

test('native Knolo adapter: lazy config, policy-bound reads, and exact-byte citation', async (t) => {
  const { tempDir, configPath } = await fixtureConfig();
  try {
    const env = {};
    const adapter = createKnoloAdapter({ env });

    await t.test('missing config is a lazy, retryable tool error', async () => {
      await assert.rejects(adapter.status(), (error) => error.code === 'KNOLO_CONFIG_REQUIRED');
      env.KNOLO_MCP_CONFIG = configPath;
      const status = await adapter.status();
      assert.equal(status.mounts.length, 1);
      assert.equal(status.mounts[0].imageId, 'glama-demo');
      assert.equal(status.mounts[0].status, 'ready');
      assert.equal(status.mounts[0].stateRoot, DEMO_STATE_ROOT);
    });

    await t.test('status, search, get, and verify use the pinned fixture', async () => {
      const status = await adapter.status();
      assert.equal(status.mounts[0].imageId, 'glama-demo');
      const search = await adapter.search({ query: 'Knowledge Image', limit: 2 });
      assert.ok(search.hits.length > 0, 'fixture search should return at least one hit');
      assert.equal(search.hits.length <= 2, true);
      assert.ok(search.receipts.length >= 1);
      const hit = search.hits[0];
      const object = await adapter.get({
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: hit.stateRoot,
        start: hit.start,
        end: hit.end,
      });
      assert.equal(object.imageId, hit.imageId);
      assert.equal(object.objectId, hit.objectId);
      assert.equal(object.stateRoot, DEMO_STATE_ROOT);
      assert.ok(object.content.length > 0);
      const verification = await adapter.verify('glama-demo');
      assert.equal(verification.results.length, 1);
      assert.equal(verification.results[0].valid, true);
      assert.equal(verification.results[0].byteSha256, DEMO_SHA256);
    });

    await t.test('a stale root is rejected', async () => {
      await assert.rejects(
        adapter.get({
          imageId: 'glama-demo',
          objectId: 'sha256-' + '0'.repeat(64),
          stateRoot: 'sha256-' + '0'.repeat(64),
        }),
        (error) => error.code === 'STATE_ROOT_MISMATCH',
      );
    });

    await t.test('portable receipt citation succeeds without service config', async () => {
      const pure = createKnoloAdapter({ env: {} });
      const citation = await pure.receiptCite({ bundlePath: skillsReceipt, imagePath: skillsImage });
      assert.equal(citation.answer.version, 'knolo-verified-answer-v1');
      assert.equal(citation.answer.pack.byteSha256, SKILLS_SHA256);
      assert.equal(citation.answer.pack.stateRoot, SKILLS_STATE_ROOT);
      assert.match(citation.answer.bundleSha256, /^sha256-[a-f0-9]{64}$/);
      assert.ok(citation.report && typeof citation.report === 'object');
    });

    await t.test('tampered image bytes are rejected', async () => {
      const tampered = Buffer.from(await readFile(skillsImage));
      tampered[tampered.length - 1] ^= 0xff;
      const tamperedPath = path.join(tempDir, 'tampered-skills.v5');
      await writeFile(tamperedPath, tampered);
      await assert.rejects(
        adapter.receiptCite({ bundlePath: skillsReceipt, imagePath: tamperedPath }),
        (error) => error.code === 'KNOLO_RECEIPT_INVALID',
      );
    });

    await t.test('a modified bundle is rejected', async () => {
      const bundle = JSON.parse(await readFile(skillsReceipt, 'utf8'));
      bundle.receipt.query = 'tampered query';
      const modifiedPath = path.join(tempDir, 'modified-receipt.json');
      await writeFile(modifiedPath, JSON.stringify(bundle));
      await assert.rejects(
        adapter.receiptCite({ bundlePath: modifiedPath, imagePath: skillsImage }),
        (error) => error.code === 'KNOLO_RECEIPT_INVALID',
      );
    });
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
