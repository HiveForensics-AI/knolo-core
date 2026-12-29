// Runnable offline LangGraph verified retriever demo (#311, References #294).
// Uses the pinned examples/glama V5 Knowledge Image, @knolo/langchain's
// KnoLoRetriever, and @knolo/tools receipt recording + replay verification.
//
// Usage:
//   node examples/langgraph-verified-retriever/index.mjs
//   node examples/langgraph-verified-retriever/index.mjs --json

import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVerifiedRetrievalGraph } from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const glamaDir = path.join(repoRoot, 'examples/glama');
const jsonMode = process.argv.includes('--json');

const pins = JSON.parse(
  await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
);
const workDir = await mkdtemp(path.join(tmpdir(), 'knolo-langgraph-demo-'));

try {
  const auditDir = path.join(workDir, 'audit');
  await mkdir(auditDir, { recursive: true });

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-demo',
    principal: 'mcp:reader',
    topK: 3,
  });

  const supported = await graph.invoke({
    question: 'What is the annual enterprise refund window?',
  });

  const unmatched = await graph.invoke({
    question: 'zzzz unindexed quantum topic',
  });

  const payload = {
    pinnedImage: {
      imagePath: 'examples/glama/demo.v5',
      sha256: pins.sha256,
      stateRoot: pins.stateRoot,
    },
    supportedRun: {
      steps: supported.steps,
      grade: supported.grade,
      receiptId: supported.receiptId,
      receiptVerified: supported.receiptVerified,
      v5QueryRoots: supported.v5QueryRoots,
      citations: supported.answer.citations,
      answerText: supported.answer.text,
      disclaimer: supported.answer.disclaimer,
    },
    unmatchedRun: {
      steps: unmatched.steps,
      grade: unmatched.grade,
      receiptId: unmatched.receiptId,
      receiptVerified: unmatched.receiptVerified,
      citations: unmatched.answer.citations,
      answerText: unmatched.answer.text,
      disclaimer: unmatched.answer.disclaimer,
    },
  };

  if (jsonMode) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log('Knolo LangGraph Verified Retriever Demo');
    console.log('=======================================');
    console.log(`Pinned stateRoot:   ${pins.stateRoot}`);
    console.log(`Pinned byteSha256:  ${pins.sha256}`);
    console.log('');
    console.log('1) Supported query:');
    console.log(`   Steps:           ${supported.steps.join(' -> ')}`);
    console.log(`   Grade:           ${supported.grade}`);
    console.log(
      `   Receipt ID:      ${supported.receiptId} (verified=${supported.receiptVerified})`
    );
    console.log(
      `   Citations:       ${supported.answer.citations.map((c) => c.objectId).join(', ')}`
    );
    console.log(
      `   Answer excerpt:  ${supported.answer.text.replace(/\s+/g, ' ').slice(0, 140)}`
    );
    console.log('');
    console.log('2) Unmatched query:');
    console.log(`   Steps:           ${unmatched.steps.join(' -> ')}`);
    console.log(`   Grade:           ${unmatched.grade}`);
    console.log(
      `   Receipt ID:      ${unmatched.receiptId} (verified=${unmatched.receiptVerified})`
    );
    console.log(`   Answer:          ${unmatched.answer.text}`);
    console.log('');
    console.log(supported.answer.disclaimer);
  }
} finally {
  await rm(workDir, { recursive: true, force: true });
}
