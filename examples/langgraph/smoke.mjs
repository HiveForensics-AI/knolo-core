// Offline test for examples/langgraph/graph.mjs.
// Runs the 3-node LangGraph-compatible verified retriever flow against the
// pinned examples/glama V5 Knowledge Image using @knolo/langchain and
// @knolo/tools, checks that a qr_ receipt is recorded and verified, and
// confirms a mismatched SHA-256 pin fails closed.
// Usage: node examples/langgraph/smoke.mjs
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runKnoloLangGraph } from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-langgraph-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const mount = {
    id: 'glama-demo',
    path: path.join(demoDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(demoDir, 'policy.json'),
    agents: ['langgraph-agent'],
    principal: 'mcp:reader',
  };

  const result = await runKnoloLangGraph(
    { question: 'refunds' },
    { mount, auditDir, agentId: 'langgraph-agent', topK: 3 }
  );

  assert.equal(
    result.pinVerified,
    true,
    'verifyPinNode must verify the image pin'
  );
  assert.equal(result.verifiedStateRoot, pins.stateRoot);
  assert.match(
    result.receiptId,
    /^qr_[a-f0-9]{24}$/,
    'retrieveNode must record a qr_ receiptId'
  );
  assert.equal(
    result.receiptVerified,
    true,
    'verifyAndSynthesizeNode must verify the receipt'
  );
  assert.ok(
    result.documents.length >= 1,
    'KnoLoRetriever must return at least one document'
  );
  assert.ok(
    result.citations.length >= 1,
    'graph must return verified citations'
  );
  assert.ok(
    result.answer.toLowerCase().includes('refund'),
    'synthesized answer must include grounded refund text'
  );

  const auditFiles = (await readdir(auditDir)).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  assert.equal(
    auditFiles.length,
    1,
    'auditDir must contain the persisted receipt file'
  );

  // Fail-closed check: tampered pin must be rejected before returning results.
  await assert.rejects(
    () =>
      runKnoloLangGraph(
        { question: 'refunds' },
        {
          mount: { ...mount, sha256: '0'.repeat(64) },
          auditDir,
          agentId: 'langgraph-agent',
        }
      ),
    /pin|sha-?256|mismatch|invalid/i,
    'tampered image pin must fail closed'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        framework: 'langgraph',
        verifiedStateRoot: result.verifiedStateRoot,
        receiptId: result.receiptId,
        documentsReturned: result.documents.length,
        citationsCount: result.citations.length,
        tamperedPinFailedClosed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
