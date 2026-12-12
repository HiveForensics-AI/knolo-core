import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildVerifiedRetrieverGraph, loadKnoloConfig } from './graph.mjs';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const fixtureScript = path.join(
  repoRoot,
  'examples/google_adk_python/prepare-fixture.mjs'
);

async function prepareConfig() {
  if (process.env.KNOLO_MCP_CONFIG) {
    return {
      configPath: process.env.KNOLO_MCP_CONFIG,
      cleanup: async () => {},
    };
  }
  const { stdout } = await execFileAsync('node', [fixtureScript], {
    cwd: repoRoot,
  });
  const configPath = stdout.trim();
  const tempRoot = path.dirname(configPath);
  return {
    configPath,
    cleanup: async () => {
      await rm(tempRoot, { recursive: true, force: true });
    },
  };
}

test('LangGraph verified retriever node searches pinned V5 image and records receiptId offline', async () => {
  const { configPath, cleanup } = await prepareConfig();
  try {
    const config = await loadKnoloConfig(configPath);
    const app = buildVerifiedRetrieverGraph(config, { topK: 4 });
    const imageId = config.mounts[0].id;

    const result = await app.invoke({
      query: 'enterprise refunds',
      imageId,
    });

    assert.equal(result.verified, true);
    assert.ok(result.stateRoot.startsWith('sha256-'));
    assert.ok(result.documents.length >= 1);
    assert.match(result.documents[0].pageContent, /Annual enterprise refunds/);
    assert.equal(
      result.documents[0].metadata.v5Query.stateRoot,
      result.stateRoot
    );
    assert.ok(result.receiptIds.length >= 1);
    assert.ok(result.receiptIds[0].startsWith('qr_'));
    assert.match(result.answer, /receiptId=qr_/);

    // Verify receipt was written to auditDir on disk.
    const auditFiles = await readdir(config.auditDir);
    assert.ok(auditFiles.length >= 1);
    const auditText = await readFile(
      path.join(config.auditDir, auditFiles[0]),
      'utf8'
    );
    assert.ok(auditText.includes(result.receiptIds[0]));

    // Verify fail-closed behavior on tampered SHA-256 pin.
    const tamperDir = await mkdtemp(
      path.join(tmpdir(), 'knolo-langgraph-tamper-')
    );
    try {
      const badConfig = structuredClone(config);
      badConfig.mounts[0].sha256 = '0'.repeat(64);
      badConfig.auditDir = path.join(tamperDir, 'audit');
      const badApp = buildVerifiedRetrieverGraph(badConfig, { topK: 4 });
      await assert.rejects(
        () => badApp.invoke({ query: 'enterprise refunds', imageId }),
        /IMAGE_INVALID/
      );
    } finally {
      await rm(tamperDir, { recursive: true, force: true });
    }
  } finally {
    await cleanup();
  }
});
