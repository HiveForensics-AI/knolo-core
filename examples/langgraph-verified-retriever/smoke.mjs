// Offline smoke tests for examples/langgraph-verified-retriever (#311, References #294).
// Verifies pinned V5 image retrieval via @knolo/langchain KnoLoRetriever,
// replayable receipt recording and verification via @knolo/tools, conditional
// LangGraph routing, determinism, tampered image fail-closed rejection,
// tampered receipt fail-closed rejection, unwritable auditDir fail-closed
// rejection, and input validation (-0 and revoked Proxy safety).
//
// Usage: node --test examples/langgraph-verified-retriever/smoke.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  RECEIPT_INTEGRITY_DISCLAIMER,
  compileStateGraph,
  createKnoloLangGraphNodes,
  createVerifiedRetrievalGraph,
  validateTopK,
  verifyPinnedImageFile,
} from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const glamaDir = path.join(repoRoot, 'examples/glama');
const indexScript = path.join(here, 'index.mjs');
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;
const STATE_ROOT_RE = /^sha256-[a-f0-9]{64}$/;

async function loadGlamaPins() {
  return JSON.parse(await readFile(path.join(glamaDir, 'pins.json'), 'utf8'));
}

async function makeTempAudit(t) {
  const workDir = await mkdtemp(path.join(tmpdir(), 'knolo-langgraph-smoke-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));
  const auditDir = path.join(workDir, 'audit');
  await mkdir(auditDir, { recursive: true });
  return { workDir, auditDir };
}

test('retrieves from pinned V5 image via @knolo/langchain, records and verifies receipt id, and routes to answer', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:reader',
    topK: 3,
  });

  const result = await graph.invoke({
    question: 'What is the annual enterprise refund window?',
  });

  assert.deepEqual(result.steps, [
    'retrieve',
    'verifyReceipt',
    'grade',
    'answer',
  ]);
  assert.equal(result.grade, 'supported');
  assert.match(result.receiptId, RECEIPT_ID_RE);
  assert.equal(result.receiptVerified, true);
  assert.equal(result.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);

  // Documents came from @knolo/langchain KnoLoRetriever on V5.
  assert.ok(result.documents.length >= 1);
  assert.equal(
    result.documents[0].metadata.compatibility,
    'knowledge-image-v5'
  );
  assert.equal(result.documents[0].metadata.v5Query.stateRoot, pins.stateRoot);
  assert.match(result.documents[0].metadata.v5Query.planRoot, STATE_ROOT_RE);
  assert.match(result.documents[0].metadata.v5Query.resultRoot, STATE_ROOT_RE);

  // Answer cites retrieved objects and carries verified receipt + disclaimer.
  assert.equal(result.answer.status, 'answered');
  assert.equal(result.answer.receiptId, result.receiptId);
  assert.equal(result.answer.receiptVerified, true);
  assert.equal(result.answer.stateRoot, pins.stateRoot);
  assert.equal(result.answer.byteSha256, pins.sha256);
  assert.equal(result.answer.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
  assert.match(result.answer.text, /30 days/i);
  assert.ok(result.answer.citations.length >= 1);
  for (const citation of result.answer.citations) {
    assert.ok(
      result.documents.some((doc) => doc.metadata.id === citation.objectId),
      `citation ${citation.objectId} must reference a retrieved document`
    );
  }

  // Receipt JSON exists on disk in auditDir and matches recorded metadata.
  const receiptOnDisk = JSON.parse(
    await readFile(result.receiptMeta.auditFile, 'utf8')
  );
  assert.equal(receiptOnDisk.receiptId, result.receiptId);
  assert.equal(receiptOnDisk.stateRoot, pins.stateRoot);
  assert.equal(receiptOnDisk.byteSha256, pins.sha256);
});

test('routes unmatched question to abstain while still recording and verifying the query receipt', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:reader',
    topK: 2,
  });

  const result = await graph.invoke({
    question: 'zzzz wwww qqqq nonexistent',
  });

  assert.deepEqual(result.steps, [
    'retrieve',
    'verifyReceipt',
    'grade',
    'abstain',
  ]);
  assert.equal(result.grade, 'insufficient');
  assert.match(result.receiptId, RECEIPT_ID_RE);
  assert.equal(result.receiptVerified, true);
  assert.equal(result.answer.status, 'abstained');
  assert.deepEqual(result.answer.citations, []);
  assert.equal(result.answer.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
});

test('produces deterministic documents, citations, and query roots across repeated runs', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:reader',
    topK: 2,
  });

  const first = await graph.invoke({
    question: 'monthly plans refund 14 days',
  });
  const second = await graph.invoke({
    question: 'monthly plans refund 14 days',
  });

  assert.deepEqual(first.steps, second.steps);
  assert.equal(first.grade, second.grade);
  assert.deepEqual(first.answer.citations, second.answer.citations);
  assert.equal(first.answer.text, second.answer.text);
  assert.deepEqual(first.v5QueryRoots, second.v5QueryRoots);
  assert.notEqual(first.receiptId, second.receiptId);
  assert.equal(first.receiptVerified, true);
  assert.equal(second.receiptVerified, true);
});

test('fails closed when the pinned V5 image bytes are tampered', async (t) => {
  const pins = await loadGlamaPins();
  const { workDir, auditDir } = await makeTempAudit(t);

  const tamperedImage = path.join(workDir, 'tampered.v5');
  await copyFile(path.join(glamaDir, 'demo.v5'), tamperedImage);
  const raw = await readFile(tamperedImage);
  raw[raw.length - 1] ^= 1;
  await writeFile(tamperedImage, raw);

  await assert.rejects(
    () =>
      createVerifiedRetrievalGraph({
        mountId: 'glama-demo',
        imagePath: tamperedImage,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(glamaDir, 'policy.json'),
        auditDir,
        agentId: 'langgraph-smoke',
        principal: 'mcp:reader',
      }),
    /PIN_SHA256_MISMATCH/
  );
});

test('fails closed when pinned stateRoot mismatches valid image bytes', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);
  const wrongStateRoot =
    pins.stateRoot.slice(0, -1) + (pins.stateRoot.endsWith('0') ? '1' : '0');

  await assert.rejects(
    () =>
      createVerifiedRetrievalGraph({
        mountId: 'glama-demo',
        imagePath: path.join(glamaDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: wrongStateRoot,
        policyPath: path.join(glamaDir, 'policy.json'),
        auditDir,
        agentId: 'langgraph-smoke',
        principal: 'mcp:reader',
      }),
    /PIN_STATE_ROOT_MISMATCH/
  );
});

test('fails closed when the recorded receipt file is tampered before verifyReceipt', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  const bundle = await createKnoloLangGraphNodes({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:reader',
    topK: 2,
  });

  const graphWithTamper = compileStateGraph({
    entryNode: 'retrieve',
    nodes: {
      retrieve: bundle.nodes.retrieve,
      tamper: async (state) => {
        const receipt = JSON.parse(
          await readFile(state.receiptMeta.auditFile, 'utf8')
        );
        receipt.query = 'tampered query text';
        await writeFile(
          state.receiptMeta.auditFile,
          `${JSON.stringify(receipt, null, 2)}\n`
        );
        return { steps: ['tamper'] };
      },
      verifyReceipt: bundle.nodes.verifyReceipt,
      grade: bundle.nodes.grade,
      answer: bundle.nodes.answer,
      abstain: bundle.nodes.abstain,
    },
    edges: {
      retrieve: 'tamper',
      tamper: 'verifyReceipt',
      verifyReceipt: 'grade',
      answer: '__end__',
      abstain: '__end__',
    },
    conditionalEdges: {
      grade: bundle.routeAfterGrade,
    },
  });

  await assert.rejects(
    () => graphWithTamper.invoke({ question: 'annual enterprise refunds' }),
    /receipt digest mismatch|IMAGE_INVALID/i
  );
});

test('fails closed when auditDir is unwritable (points to an existing file)', async (t) => {
  const pins = await loadGlamaPins();
  const { workDir } = await makeTempAudit(t);
  const notADir = path.join(workDir, 'not-a-directory');
  await writeFile(notADir, 'blocking file\n');

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir: notADir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:reader',
    topK: 2,
  });

  await assert.rejects(
    () => graph.invoke({ question: 'annual enterprise refunds' }),
    /AUDIT_UNAVAILABLE|audit|EEXIST|ENOTDIR/i
  );
});

test('rejects invalid topK (including -0) and handles revoked Proxy inputs fail-closed', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  for (const invalid of [
    -0,
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '2',
    null,
  ]) {
    assert.throws(() => validateTopK(invalid), RangeError);
    await assert.rejects(
      () =>
        createVerifiedRetrievalGraph({
          mountId: 'glama-demo',
          imagePath: path.join(glamaDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          auditDir,
          topK: invalid,
        }),
      RangeError
    );
  }

  const { proxy: revokedConfig, revoke: revokeConfig } = Proxy.revocable(
    {},
    {}
  );
  revokeConfig();
  await assert.rejects(
    () => createVerifiedRetrievalGraph(revokedConfig),
    TypeError
  );

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
  });
  const { proxy: revokedInput, revoke: revokeInput } = Proxy.revocable({}, {});
  revokeInput();
  await assert.rejects(() => graph.invoke(revokedInput), TypeError);
});

test('fails closed when pinned V5 image is tampered mid-session after graph creation', async (t) => {
  const pins = await loadGlamaPins();
  const { workDir, auditDir } = await makeTempAudit(t);

  const imageCopy = path.join(workDir, 'live.v5');
  await copyFile(path.join(glamaDir, 'demo.v5'), imageCopy);

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: imageCopy,
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:reader',
    topK: 2,
  });

  // Tamper the image on disk before invocation.
  const raw = await readFile(imageCopy);
  raw[raw.length - 1] ^= 1;
  await writeFile(imageCopy, raw);

  await assert.rejects(
    () => graph.invoke({ question: 'annual enterprise refunds' }),
    /PIN_SHA256_MISMATCH/
  );
});

test('fails closed when policy file does not match the image commit policy root', async (t) => {
  const pins = await loadGlamaPins();
  const { workDir, auditDir } = await makeTempAudit(t);
  const wrongPolicyPath = path.join(workDir, 'wrong-policy.json');
  await writeFile(
    wrongPolicyPath,
    `${JSON.stringify({ version: 1, default: 'deny', rules: [] }, null, 2)}\n`
  );

  await assert.rejects(
    () =>
      createVerifiedRetrievalGraph({
        mountId: 'glama-demo',
        imagePath: path.join(glamaDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: wrongPolicyPath,
        auditDir,
        agentId: 'langgraph-smoke',
        principal: 'mcp:reader',
        topK: 2,
      }),
    /policy root does not match|IMAGE_INVALID/i
  );
});

test('fails closed when mount policy denies query access for an unauthorized principal', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
    agentId: 'langgraph-smoke',
    principal: 'mcp:unauthorized',
    topK: 2,
  });

  await assert.rejects(
    () => graph.invoke({ question: 'annual enterprise refunds' }),
    /ACCESS_DENIED|denies query access/i
  );
});

test('runnable CLI demo exits 0 with valid JSON, verified receipt id, and disclaimer', async () => {
  const proc = spawnSync(process.execPath, [indexScript, '--json'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  const payload = JSON.parse(proc.stdout);
  assert.deepEqual(payload.supportedRun.steps, [
    'retrieve',
    'verifyReceipt',
    'grade',
    'answer',
  ]);
  assert.match(payload.supportedRun.receiptId, RECEIPT_ID_RE);
  assert.equal(payload.supportedRun.receiptVerified, true);
  assert.equal(payload.supportedRun.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
  assert.deepEqual(payload.unmatchedRun.steps, [
    'retrieve',
    'verifyReceipt',
    'grade',
    'abstain',
  ]);
  assert.match(payload.unmatchedRun.receiptId, RECEIPT_ID_RE);
  assert.equal(payload.unmatchedRun.receiptVerified, true);
});

test('example README and integration doc pin current package versions and include integrity disclaimer', async () => {
  const exampleReadme = await readFile(path.join(here, 'README.md'), 'utf8');
  const integrationDoc = await readFile(
    path.join(repoRoot, 'docs/integrations/langgraph.md'),
    'utf8'
  );
  for (const content of [exampleReadme, integrationDoc]) {
    assert.match(content, /@knolo\/langchain@6\.2\.1/);
    assert.match(content, /@knolo\/core@6\.2\.8/);
    assert.match(content, /@knolo\/tools@0\.2\.5/);
    assert.match(content, /@knolo\/mcp@0\.2\.7/);
    assert.match(
      content,
      /A receipt is an integrity check; it does not mean a claim is proven\./
    );
  }
});

test('rejects non-plain objects, inherited prototype properties, prototype node names, and hostile steps arrays', async (t) => {
  const pins = await loadGlamaPins();
  const { auditDir } = await makeTempAudit(t);

  // Non-plain objects and null/revoked-Proxy params fail closed before destructuring.
  await assert.rejects(() => verifyPinnedImageFile(null), TypeError);
  await assert.rejects(() => verifyPinnedImageFile(new Date()), TypeError);
  const { proxy: revokedPin, revoke: revokePin } = Proxy.revocable({}, {});
  revokePin();
  await assert.rejects(() => verifyPinnedImageFile(revokedPin), TypeError);

  assert.throws(() => compileStateGraph(null), TypeError);
  assert.throws(() => compileStateGraph(new Map()), TypeError);
  const { proxy: revokedSpec, revoke: revokeSpec } = Proxy.revocable({}, {});
  revokeSpec();
  assert.throws(() => compileStateGraph(revokedSpec), TypeError);

  // Prototype-chain node names like 'toString' must not resolve to Object.prototype.toString.
  const protoGraph = compileStateGraph({
    entryNode: 'toString',
    nodes: {},
    edges: {},
  });
  await assert.rejects(
    () => protoGraph.invoke({ question: 'refunds' }),
    /Unknown graph node "toString"/
  );

  // Inherited prototype fields like Object.create({ receiptVerified: true }) are rejected.
  const bundle = await createKnoloLangGraphNodes({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
  });
  const forgedState = Object.create({
    receiptVerified: true,
    documents: [],
    question: 'refunds',
    receiptId: 'qr_000000000000000000000000',
    receiptMeta: { stateRoot: pins.stateRoot, byteSha256: pins.sha256 },
  });
  await assert.rejects(() => bundle.nodes.grade(forgedState), TypeError);
  assert.throws(() => bundle.nodes.answer(forgedState), TypeError);
  assert.throws(() => bundle.nodes.abstain(forgedState), TypeError);
  await assert.rejects(
    () => createVerifiedRetrievalGraph(new Date()),
    TypeError
  );

  // Sparse arrays and hostile-length Proxies for input.steps fail closed.
  const graph = await createVerifiedRetrievalGraph({
    mountId: 'glama-demo',
    imagePath: path.join(glamaDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(glamaDir, 'policy.json'),
    auditDir,
  });
  const sparse = [];
  sparse[2] = 'x';
  await assert.rejects(
    () => graph.invoke({ question: 'refunds', steps: sparse }),
    TypeError
  );
  const throwingLenSteps = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') throw new Error('boom-len');
      return Reflect.get(target, prop);
    },
  });
  await assert.rejects(
    () => graph.invoke({ question: 'refunds', steps: throwingLenSteps }),
    TypeError
  );
  const negZeroLenSteps = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop);
    },
  });
  await assert.rejects(
    () => graph.invoke({ question: 'refunds', steps: negZeroLenSteps }),
    RangeError
  );
});
