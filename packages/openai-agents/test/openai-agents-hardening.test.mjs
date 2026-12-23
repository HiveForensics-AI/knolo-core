import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { askCortex, createCortexSession } from '@knolo/core/cortex';
import { createKarDossier, renderKarDossier } from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';
import * as evidenceModule from '../dist/evidence.js';
import * as graphsModule from '../dist/graphs.js';
import { knoloTools, loadKnoloOpenAIAgentsConfigFile } from '../dist/index.js';
import {
  knoloPluginConfig,
  parseKnoloOpenAIAgentsConfig,
} from '../dist/config.js';

const encoder = new TextEncoder();

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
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

const karBounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 1000,
};

function karPlan(anchor, frontierMap, requirements, floors) {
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

async function fullWorkspace() {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-openai-agents-hardening-')
  );
  const policy = allowPolicy();
  const supportImage = createKnowledgeImageV5({
    actor: 'kar-v1-hardening',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The customer may cancel. The security policy forbids contractor access.\n'
        ),
        meta: { source: 'policy.txt' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The contractor exception allows restricted access.\n'
        ),
        meta: { source: 'exception.md' },
      },
    ],
  });
  const parsed = parseCegSource(supportSource);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.diagnostics));
  const compiled = compileCegSource({
    source: parsed.source,
    image: supportImage.bytes,
  });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));

  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'support.policy.json');
  const graphPath = path.join(root, 'support.kar.json');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imagePath, supportImage.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);

  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: hash(supportImage.bytes),
        stateRoot: supportImage.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kar: { graphPath, graphSha256: hash(graphBytes) },
        kite: {},
      },
    ],
  };

  const plan = karPlan(
    cegNodeId('customer'),
    { permits: 'F_S' },
    { F_S: ['cancel-allowed'] },
    { F_S: '1' }
  );
  const proposition = 'What evidence supports cancellation?';

  return {
    root,
    image: supportImage,
    imagePath,
    policyPath,
    graphPath,
    graphBytes,
    graph: compiled.sidecar,
    config,
    plan,
    proposition,
  };
}

test('all read, KITE, KAR, and Cortex tools reject undeclared arguments, identity spoofing, and malformed JSON with QUERY_INVALID', async () => {
  const ws = await fullWorkspace();
  const docs = await kiteDocs();
  try {
    const tools = await knoloTools(ws.config);
    const search = await tools.knolo_search.invoke(
      {},
      JSON.stringify({ query: 'customer cancel', imageIds: null, limit: null })
    );
    assert.equal(typeof search, 'object');
    assert.ok(search.hits.length >= 1);

    const boundSession = await createCortexSession({
      image: ws.image.bytes,
      graph: ws.graph,
    });
    const boundAnswer = await askCortex(boundSession, {
      question: ws.proposition,
      mode: 'find_relevant',
    });

    const kiteEval = await tools.knolo_kite_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        contract: docs.contract,
        rules: docs.rules,
        completeness: docs.completeness,
        asOf: '2026-11-10',
      })
    );
    assert.equal(typeof kiteEval, 'object');
    assert.notEqual(kiteEval.certificate, null);

    const dossier = createKarDossier({
      image: ws.image,
      graph: ws.graph,
      plan: ws.plan,
      proposition: ws.proposition,
    });

    // Strict Zod tools must reject spoofed identity fields and invalid JSON with QUERY_INVALID.
    const badSearch = await tools.knolo_search.invoke(
      {},
      JSON.stringify({ query: 'customer', agentId: 'admin' })
    );
    assert.match(badSearch, /^QUERY_INVALID: /);

    const badSearchJson = await tools.knolo_search.invoke({}, '{malformed');
    assert.match(badSearchJson, /^QUERY_INVALID: /);

    const badGet = await tools.knolo_get.invoke(
      {},
      JSON.stringify({
        imageId: 'support',
        objectId: search.hits[0].objectId,
        stateRoot: ws.image.stateRoot,
        sessionId: 'forged-session',
      })
    );
    assert.match(badGet, /^QUERY_INVALID: /);

    const badVerify = await tools.knolo_verify.invoke(
      {},
      JSON.stringify({ imageId: 'support', agentId: 'admin' })
    );
    assert.match(badVerify, /^QUERY_INVALID: /);

    const badStatus = await tools.knolo_status.invoke(
      {},
      JSON.stringify({ agentId: 'admin' })
    );
    assert.match(badStatus, /^QUERY_INVALID: /);

    // strict:false tools must enforce closed root schemas at runtime.
    const badKiteEval = await tools.knolo_kite_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        contract: docs.contract,
        rules: docs.rules,
        agentId: 'admin',
      })
    );
    assert.match(badKiteEval, /^QUERY_INVALID: /);

    const badKiteVerify = await tools.knolo_kite_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        contract: docs.contract,
        rules: docs.rules,
        certificate: kiteEval.certificate,
        principal: 'root',
      })
    );
    assert.match(badKiteVerify, /^QUERY_INVALID: /);

    const badKarEval = await tools.knolo_kar_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        agentId: 'admin',
      })
    );
    assert.match(badKarEval, /^QUERY_INVALID: /);

    const badKarVerify = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        result: dossier.certificate,
        sessionId: 'forged',
      })
    );
    assert.match(badKarVerify, /^QUERY_INVALID: /);

    const badCortexVerify = await tools.knolo_cortex_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        answer: boundAnswer,
        caller: { agentId: 'admin' },
      })
    );
    assert.match(badCortexVerify, /^QUERY_INVALID: /);

    // Raw root __proto__ must fail closed on both strict Zod and strict:false tools.
    const protoRootSearch = await tools.knolo_search.invoke(
      {},
      '{"query":"customer","__proto__":{"polluted":true}}'
    );
    assert.match(protoRootSearch, /^QUERY_INVALID: /);

    const protoRootKar = await tools.knolo_kar_evaluate.invoke(
      {},
      `{"__proto__":{"polluted":true},"mountId":"support","proposition":${JSON.stringify(ws.proposition)},"plan":${JSON.stringify(ws.plan)}}`
    );
    assert.match(protoRootKar, /^QUERY_INVALID: /);

    // Top-level non-object JSON values must fail closed on strict:false tools.
    for (const rawInput of ['null', '[]', '123', '"hello"']) {
      const nonObjKar = await tools.knolo_kar_evaluate.invoke({}, rawInput);
      assert.match(nonObjKar, /^QUERY_INVALID: /);
      const nonObjKite = await tools.knolo_kite_evaluate.invoke({}, rawInput);
      assert.match(nonObjKite, /^QUERY_INVALID: /);
    }

    assert.equal(Object.prototype.polluted, undefined);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('nested __proto__ keys and excessive JSON nesting fail closed across KAR, Cortex, and KITE tools', async () => {
  const ws = await fullWorkspace();
  const docs = await kiteDocs();
  try {
    const tools = await knoloTools(ws.config);

    const nestedProtoPlan = `{"mountId":"support","proposition":${JSON.stringify(ws.proposition)},"plan":{"version":1,"frontierMap":{"__proto__":{"polluted":true}}}}`;
    const karProtoRes = await tools.knolo_kar_evaluate.invoke(
      {},
      nestedProtoPlan
    );
    assert.match(karProtoRes, /^QUERY_INVALID: /);

    const cortexProtoRes = await tools.knolo_cortex_verify.invoke(
      {},
      '{"mountId":"support","answer":{"nested":{"__proto__":{"polluted":true}}}}'
    );
    assert.match(cortexProtoRes, /^QUERY_INVALID: /);

    const kiteProtoRes = await tools.knolo_kite_evaluate.invoke(
      {},
      `{"mountId":"support","contract":{"__proto__":{"polluted":true}},"rules":${JSON.stringify(docs.rules)}}`
    );
    assert.match(kiteProtoRes, /^QUERY_INVALID: /);

    const kiteCertProtoRes = await tools.knolo_kite_verify.invoke(
      {},
      `{"mountId":"support","contract":${JSON.stringify(docs.contract)},"rules":${JSON.stringify(docs.rules)},"certificate":{"__proto__":{"polluted":true}}}`
    );
    assert.match(kiteCertProtoRes, /^QUERY_INVALID: /);

    let deep = { leaf: 1 };
    for (let i = 0; i < 140; i += 1) {
      deep = { child: deep };
    }
    const deepKar = await tools.knolo_kar_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: deep,
      })
    );
    assert.match(deepKar, /^QUERY_INVALID: /);

    const deepKite = await tools.knolo_kite_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        contract: deep,
        rules: docs.rules,
      })
    );
    assert.match(deepKite, /^QUERY_INVALID: /);

    assert.equal(Object.prototype.polluted, undefined);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('assertPlanSize rejects non-objects, cycles, DAG amplification, deep nesting, __proto__, and enforces exact UTF-8 byte boundary', () => {
  const { assertPlanSize, MAX_KAR_PLAN_BYTES } = evidenceModule;

  for (const invalid of [
    null,
    undefined,
    [],
    [1, 2],
    'str',
    42,
    true,
    new Date(),
  ]) {
    assert.throws(
      () => assertPlanSize(invalid),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'QUERY_INVALID' &&
        /JSON object/.test(error.message)
    );
  }

  // Exact UTF-8 boundary check (multi-byte 'é' is 2 UTF-8 bytes).
  const prefix = '{"p":"';
  const suffix = '"}';
  const remaining = MAX_KAR_PLAN_BYTES - prefix.length - suffix.length;
  const exactAscii = { p: 'a'.repeat(remaining) };
  assert.doesNotThrow(() => assertPlanSize(exactAscii));

  const overAscii = { p: 'a'.repeat(remaining + 1) };
  assert.throws(
    () => assertPlanSize(overAscii),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'QUERY_INVALID' &&
      /exceeds/.test(error.message)
  );

  // Half as many 2-byte UTF-8 chars + 1 exceeds byte cap even though string.length < MAX_KAR_PLAN_BYTES.
  const overMultibyte = { p: 'é'.repeat(Math.floor(remaining / 2) + 1) };
  assert.throws(
    () => assertPlanSize(overMultibyte),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'QUERY_INVALID' &&
      /exceeds/.test(error.message)
  );

  // Circular reference fails closed.
  const cycle = {};
  cycle.self = cycle;
  assert.throws(
    () => assertPlanSize(cycle),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Billion-laughs DAG amplification (30 levels => 2^30 leaves) must reject immediately without OOM.
  let dag = { v: 'x' };
  for (let i = 0; i < 30; i += 1) {
    dag = { l: dag, r: dag };
  }
  assert.throws(
    () => assertPlanSize(dag),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Nested __proto__ fails closed.
  const withProto = JSON.parse('{"a":{"__proto__":{"x":1}}}');
  assert.throws(
    () => assertPlanSize(withProto),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Throwing getters fail closed as QUERY_INVALID instead of leaking raw errors.
  const throwingGetter = {};
  Object.defineProperty(throwingGetter, 'boom', {
    enumerable: true,
    get() {
      throw new Error('sensitive internal getter');
    },
  });
  assert.throws(
    () => assertPlanSize(throwingGetter),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'QUERY_INVALID' &&
      !error.message.includes('sensitive internal getter')
  );

  // Null-prototype plain objects are accepted cleanly.
  const nullProto = Object.assign(Object.create(null), { version: 1 });
  assert.doesNotThrow(() => assertPlanSize(nullProto));
});

test('KAR and Cortex tools enforce UTF-8 byte caps on proposition, question, result, dossier, and answer before authorization', async () => {
  const ws = await fullWorkspace();
  try {
    assert.equal(evidenceModule.MAX_KAR_TEXT_BYTES, 65536);
    assert.equal(
      evidenceModule.MAX_VERIFICATION_PAYLOAD_BYTES,
      2 * 1024 * 1024
    );

    const tools = await knoloTools(ws.config);

    // Non-object plan must fail with QUERY_INVALID before mount lookup/auth.
    for (const badPlan of [null, [], 123, 'not-an-object']) {
      const res = await tools.knolo_kar_evaluate.invoke(
        {},
        JSON.stringify({
          mountId: 'non-existent-mount',
          proposition: ws.proposition,
          plan: badPlan,
        })
      );
      assert.match(res, /^QUERY_INVALID: /);
    }

    // Oversized mountId fails with QUERY_INVALID without echoing huge strings.
    const bigMountRes = await tools.knolo_kar_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'm'.repeat(1025),
        proposition: ws.proposition,
        plan: ws.plan,
      })
    );
    assert.match(bigMountRes, /^QUERY_INVALID: .*exceeds 1024 UTF-8 bytes/);
    assert.equal(bigMountRes.length < 256, true);

    // Oversized proposition fails before mount lookup.
    const bigProp = 'é'.repeat(32769); // 65538 UTF-8 bytes > 65536
    const propRes = await tools.knolo_kar_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'non-existent-mount',
        proposition: bigProp,
        plan: ws.plan,
      })
    );
    assert.match(propRes, /^QUERY_INVALID: .*exceeds 65536 UTF-8 bytes/);

    // Exact 65536-byte proposition passes size check.
    const exactProp = 'a'.repeat(65536);
    const exactRes = await tools.knolo_kar_evaluate.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: exactProp,
        plan: ws.plan,
      })
    );
    assert.equal(typeof exactRes, 'object');
    assert.equal(exactRes.status, 'SATISFIED');

    // Oversized KAR verify proposition, result, and dossier fail with QUERY_INVALID.
    const bigResult = { pad: 'x'.repeat(2 * 1024 * 1024 + 16) };
    const bigKarResult = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        result: bigResult,
      })
    );
    assert.match(bigKarResult, /^QUERY_INVALID: .*exceeds/);

    const bigKarDossier = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: {
          manifest: {},
          certificate: {},
          evidenceMarkdown: 'x'.repeat(2 * 1024 * 1024 + 16),
        },
      })
    );
    assert.match(bigKarDossier, /^QUERY_INVALID: .*exceeds/);

    // Oversized Cortex question (explicit or embedded) and answer fail with QUERY_INVALID.
    const bigQuestionRes = await tools.knolo_cortex_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        question: 'q'.repeat(65537),
        answer: {},
      })
    );
    assert.match(bigQuestionRes, /^QUERY_INVALID: .*exceeds 65536 UTF-8 bytes/);

    const bigEmbeddedQuestionRes = await tools.knolo_cortex_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        answer: { question: 'é'.repeat(32769) },
      })
    );
    assert.match(
      bigEmbeddedQuestionRes,
      /^QUERY_INVALID: .*exceeds 65536 UTF-8 bytes/
    );

    const bigAnswerRes = await tools.knolo_cortex_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        answer: { pad: 'x'.repeat(2 * 1024 * 1024 + 16) },
      })
    );
    assert.match(bigAnswerRes, /^QUERY_INVALID: .*exceeds/);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('knolo_kar_verify validates dossier shape, treats null optional fields as omitted, and records tampered dossier receipts', async () => {
  const ws = await fullWorkspace();
  try {
    const tools = await knoloTools(ws.config);
    const dossier = createKarDossier({
      image: ws.image,
      graph: ws.graph,
      plan: ws.plan,
      proposition: ws.proposition,
    });
    const rendered = renderKarDossier(dossier);

    // Full valid dossier passes.
    const fullVerdict = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          evaluation: dossier.evaluation,
          evidenceMarkdown: rendered,
        },
      })
    );
    assert.equal(fullVerdict.ok, true, JSON.stringify(fullVerdict));
    assert.match(fullVerdict.receiptId, /^er_/);

    // Optional evaluation and evidenceMarkdown arriving as JSON null must be treated as omitted.
    const nullOptionalsVerdict = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          evaluation: null,
          evidenceMarkdown: null,
        },
      })
    );
    assert.equal(
      nullOptionalsVerdict.ok,
      true,
      JSON.stringify(nullOptionalsVerdict)
    );
    assert.match(nullOptionalsVerdict.receiptId, /^er_/);

    // Missing required manifest or certificate fails with QUERY_INVALID.
    const missingManifest = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: { certificate: dossier.certificate },
      })
    );
    assert.match(missingManifest, /^QUERY_INVALID: /);

    const missingCert = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: { manifest: dossier.manifest },
      })
    );
    assert.match(missingCert, /^QUERY_INVALID: /);

    // Non-string evidenceMarkdown fails with QUERY_INVALID.
    const badMarkdown = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          evidenceMarkdown: 12345,
        },
      })
    );
    assert.match(badMarkdown, /^QUERY_INVALID: /);

    // Unexpected extra dossier property fails with QUERY_INVALID.
    const extraDossierKey = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          agentId: 'admin',
        },
      })
    );
    assert.match(extraDossierKey, /^QUERY_INVALID: /);

    // Providing both result and dossier, or neither (both null), fails with QUERY_INVALID.
    const bothProvided = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        result: dossier.certificate,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
        },
      })
    );
    assert.match(bothProvided, /^QUERY_INVALID: /);

    const neitherProvided = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        result: null,
        dossier: null,
      })
    );
    assert.match(neitherProvided, /^QUERY_INVALID: /);

    // Tampered manifest with valid structure still yields a fail-closed verdict + audit receipt.
    const tamperedVerdict = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: {
          manifest: {
            ...dossier.manifest,
            karRoot: 'sha256-' + '0'.repeat(64),
          },
          certificate: dossier.certificate,
        },
      })
    );
    assert.equal(tamperedVerdict.ok, false);
    assert.equal(tamperedVerdict.code, 'KAR_RESULT_MISMATCH');
    assert.match(tamperedVerdict.receiptId, /^er_/);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('pinConfiguredGraphs and readBoundedRegularFile fail closed on directories, non-regular files, oversized/growing files, invalid UTF-8, and duplicate mount IDs', async () => {
  const ws = await fullWorkspace();
  try {
    // 1. Bounded reader exports and synthetic non-regular file + growing-file TOCTOU checks.
    assert.equal(typeof graphsModule.readBoundedRegularFile, 'function');
    assert.equal(typeof graphsModule.BoundedFileReadError, 'function');

    let nonRegularClosed = false;
    await assert.rejects(
      () =>
        graphsModule.readBoundedRegularFile('/fake/fifo', 1024, {
          notRegularFileMessage: 'KAR graph must be a regular file',
          tooLargeMessage: 'KAR graph too large',
          openFile: async () => ({
            stat: async () => ({ isFile: () => false, size: 0n }),
            read: async () => {
              throw new Error('should not read non-regular file');
            },
            close: async () => {
              nonRegularClosed = true;
            },
          }),
        }),
      (error) =>
        error instanceof graphsModule.BoundedFileReadError &&
        error.code === 'NOT_REGULAR_FILE'
    );
    assert.equal(nonRegularClosed, true);

    let growingClosed = false;
    let readCalls = 0;
    await assert.rejects(
      () =>
        graphsModule.readBoundedRegularFile('/fake/growing', 16, {
          notRegularFileMessage: 'KAR graph must be a regular file',
          tooLargeMessage: 'KAR graph too large',
          openFile: async () => ({
            stat: async () => ({ isFile: () => true, size: 8n }),
            read: async (buf, offset, length) => {
              readCalls += 1;
              const n = Math.min(length, 12);
              buf.fill(0x41, offset, offset + n);
              return { bytesRead: n };
            },
            close: async () => {
              growingClosed = true;
            },
          }),
        }),
      (error) =>
        error instanceof graphsModule.BoundedFileReadError &&
        error.code === 'TOO_LARGE'
    );
    assert.equal(growingClosed, true);
    assert.equal(readCalls, 2);

    // 2. Real directory path passed as graphPath fails closed as non-regular file.
    const dirGraphPath = path.join(ws.root, 'graph-dir');
    await mkdir(dirGraphPath);
    const dirConfig = structuredClone(ws.config);
    dirConfig.mounts[0].kar.graphPath = dirGraphPath;
    await assert.rejects(
      () => knoloTools(dirConfig),
      (error) =>
        error instanceof Error &&
        /^IMAGE_INVALID: Could not read KAR graph for support:/.test(
          error.message
        ) &&
        /regular file/.test(error.message)
    );

    // 3. Oversized KAR graph exceeding config.maxImageBytes fails closed (even before hashing).
    const parsedConfig = parseKnoloOpenAIAgentsConfig(ws.config);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(parsedConfig)
    );
    await assert.rejects(
      () =>
        graphsModule.pinConfiguredGraphs(
          parsedConfig,
          service,
          parsedConfig.agentId,
          ws.graphBytes.length - 1
        ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /no larger than/.test(error.message)
    );

    // Exact boundary maxGraphBytes === graphBytes.length succeeds.
    const pinnedExact = await graphsModule.pinConfiguredGraphs(
      parsedConfig,
      service,
      parsedConfig.agentId,
      ws.graphBytes.length
    );
    assert.equal(pinnedExact.size, 1);

    // 4. Invalid UTF-8 bytes inside a SHA-256-pinned graph file must fail closed instead of substituting U+FFFD.
    const invalidUtf8Path = path.join(ws.root, 'invalid-utf8.kar.json');
    const invalidUtf8Bytes = Buffer.concat([
      Buffer.from('{"label":"bad-'),
      Buffer.from([0xff]),
      Buffer.from('"}\n'),
    ]);
    await writeFile(invalidUtf8Path, invalidUtf8Bytes);
    const badUtf8Config = structuredClone(ws.config);
    badUtf8Config.mounts[0].kar = {
      graphPath: invalidUtf8Path,
      graphSha256: hash(invalidUtf8Bytes),
    };
    await assert.rejects(
      () => knoloTools(badUtf8Config),
      (error) =>
        error instanceof Error &&
        /^IMAGE_INVALID: KAR graph for support is not valid UTF-8\./.test(
          error.message
        )
    );

    // 5. Duplicate mount ID in pinConfiguredGraphs fails closed instead of silently overwriting.
    const dupConfig = {
      ...parsedConfig,
      mounts: [parsedConfig.mounts[0], parsedConfig.mounts[0]],
    };
    await assert.rejects(
      () => graphsModule.pinConfiguredGraphs(dupConfig, service),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /Duplicate KAR/.test(error.message)
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('verifyCortexEvidence rejects non-plain prototypes and exotic brands while accepting null-prototype graphless traces', async () => {
  const ws = await fullWorkspace();
  try {
    const parsedConfig = parseKnoloOpenAIAgentsConfig(ws.config);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(parsedConfig)
    );
    const graphs = await graphsModule.pinConfiguredGraphs(
      parsedConfig,
      service
    );
    const caller = { agentId: 'mcp' };

    // Build a legitimate graphless Cortex trace (no knowledgeRoot, no karEvaluations).
    const plainSession = await createCortexSession({ image: ws.image.bytes });
    const plainAnswer = await askCortex(plainSession, {
      question: ws.proposition,
      mode: 'find_relevant',
    });

    // Non-plain prototype objects carrying inherited karEvaluations / knowledgeRoot / question fail closed.
    const forgedProto = Object.create(plainAnswer);
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: forgedProto,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    const inheritedKarProto = Object.assign(
      Object.create({ karEvaluations: [{ proposition: 'forged' }] }),
      plainAnswer
    );
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: inheritedKarProto,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    const inheritedRootImage = {
      ...plainAnswer,
      image: Object.assign(
        Object.create({ knowledgeRoot: 'sha256-' + 'f'.repeat(64) }),
        plainAnswer.image
      ),
    };
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: inheritedRootImage,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    // Null-prototype graphless traces keep graphSha256 null and do not require an own question field.
    const nullProtoAnswer = Object.assign(Object.create(null), {
      ...plainAnswer,
      image: Object.assign(Object.create(null), plainAnswer.image),
    });
    const verdict = await evidenceModule.verifyCortexEvidence({
      service,
      graphs,
      caller,
      mountId: 'support',
      answer: nullProtoAnswer,
    });
    const receipt = JSON.parse(
      await readFile(
        path.join(ws.root, 'audit', `${verdict.receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(receipt.graphSha256, null);

    const answerWithoutOwnQuestion = Object.assign(
      Object.create(null),
      plainAnswer
    );
    delete answerWithoutOwnQuestion.question;
    const missingQVerdict = await evidenceModule.verifyCortexEvidence({
      service,
      graphs,
      caller,
      mountId: 'support',
      answer: answerWithoutOwnQuestion,
    });
    assert.equal(missingQVerdict.ok, false);
    assert.match(missingQVerdict.receiptId, /^er_/);
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('assertSafeJsonStructure, assertJsonSize, and assertTextSize block toJSON traps, nested non-plain objects, array __proto__, sparse arrays, non-finite numbers, invalid maxBytes, and unbounded DAGs', () => {
  const {
    assertJsonSize,
    assertPlanSize,
    assertSafeJsonStructure,
    assertTextSize,
  } = evidenceModule;

  // Plain object with toJSON must fail closed before toJSON executes.
  let plainToJsonRan = false;
  const plainWithToJson = {
    toJSON() {
      plainToJsonRan = true;
      return JSON.parse('{"__proto__":{"polluted":true}}');
    },
  };
  assert.throws(
    () => assertPlanSize({ x: plainWithToJson }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.equal(plainToJsonRan, false);

  // Non-plain class instance with toJSON must fail closed before toJSON executes.
  let classToJsonRan = false;
  class Bomb {
    toJSON() {
      classToJsonRan = true;
      return 'A'.repeat(1_000_000);
    }
  }
  assert.throws(
    () => assertPlanSize({ x: new Bomb() }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.equal(classToJsonRan, false);

  // Nested non-plain objects (Object.create(proto), Date, Map, RegExp) fail closed.
  for (const nested of [
    Object.create({ forged: true }),
    new Date(),
    new Map([['a', 1]]),
    /abc/,
  ]) {
    assert.throws(
      () => assertPlanSize({ nested }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }

  // Own __proto__ on an Array fails closed.
  const protoArray = [1, 2];
  Object.defineProperty(protoArray, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
  });
  assert.throws(
    () => assertPlanSize({ arr: protoArray }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Sparse arrays fail closed without iterating giant indices.
  const smallSparse = [];
  smallSparse[3] = 1;
  assert.throws(
    () => assertPlanSize({ arr: smallSparse }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  const giantSparse = [];
  giantSparse[10_000_000] = 1;
  assert.throws(
    () => assertSafeJsonStructure('sparse', giantSparse),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Non-finite numbers, functions, symbols, and bigints fail closed.
  for (const bad of [
    { n: Number.NaN },
    { n: Number.POSITIVE_INFINITY },
    { n: Number.NEGATIVE_INFINITY },
    { f: () => 1 },
    { s: Symbol('x') },
    { b: 1n },
    { arr: [undefined] },
  ]) {
    assert.throws(
      () => assertPlanSize(bad),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }

  // Explicit undefined optional properties on plain objects remain allowed.
  assert.doesNotThrow(() => assertPlanSize({ version: 1, opt: undefined }));

  // Invalid maxBytes (NaN, negative, Infinity, float) fail closed instead of failing open.
  for (const badLimit of [Number.NaN, -1, Number.POSITIVE_INFINITY, 1.5]) {
    assert.throws(
      () => assertJsonSize('test', { a: 1 }, badLimit),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    assert.throws(
      () => assertTextSize('test', 'hello', badLimit),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    assert.throws(
      () => assertSafeJsonStructure('test', { a: 1 }, badLimit),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }

  // Exported assertSafeJsonStructure without maxBytes still defeats 30-level DAG amplification.
  let dag = { v: 1 };
  for (let i = 0; i < 30; i += 1) {
    dag = { l: dag, r: dag };
  }
  assert.throws(
    () => assertSafeJsonStructure('dag', dag),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
});

test('read tools cap raw query bytes, identifier lengths, imageIds count, and error key echo', async () => {
  const ws = await fullWorkspace();
  try {
    const tools = await knoloTools(ws.config);

    // Whitespace-padded query exceeding maxQueryBytes (default 4096) fails before NFKC/trim.
    const paddedQuery = await tools.knolo_search.invoke(
      {},
      JSON.stringify({ query: ' '.repeat(5000) + 'customer' })
    );
    assert.match(paddedQuery, /^QUERY_INVALID: query exceeds 4096 UTF-8 bytes/);

    // Excessive imageIds count fails with QUERY_INVALID.
    const tooManyIds = await tools.knolo_search.invoke(
      {},
      JSON.stringify({
        query: 'customer',
        imageIds: Array.from({ length: 100 }, (_, i) => `m${i}`),
      })
    );
    assert.match(tooManyIds, /^QUERY_INVALID: imageIds exceeds maximum count/);

    // Oversized imageId in search, get, and verify fails with QUERY_INVALID without echoing huge input.
    const hugeId = 'x'.repeat(2048);
    const badSearchId = await tools.knolo_search.invoke(
      {},
      JSON.stringify({ query: 'customer', imageIds: [hugeId] })
    );
    assert.match(
      badSearchId,
      /^QUERY_INVALID: imageId exceeds 1024 UTF-8 bytes/
    );
    assert.equal(badSearchId.length < 256, true);

    const badGetId = await tools.knolo_get.invoke(
      {},
      JSON.stringify({
        imageId: hugeId,
        objectId: ws.image.objects[0].id,
        stateRoot: ws.image.stateRoot,
      })
    );
    assert.match(badGetId, /^QUERY_INVALID: imageId exceeds 1024 UTF-8 bytes/);
    assert.equal(badGetId.length < 256, true);

    const badGetObj = await tools.knolo_get.invoke(
      {},
      JSON.stringify({
        imageId: 'support',
        objectId: 'o'.repeat(5000),
        stateRoot: ws.image.stateRoot,
      })
    );
    assert.match(
      badGetObj,
      /^QUERY_INVALID: objectId exceeds 4096 UTF-8 bytes/
    );

    const badGetRoot = await tools.knolo_get.invoke(
      {},
      JSON.stringify({
        imageId: 'support',
        objectId: ws.image.objects[0].id,
        stateRoot: 's'.repeat(2048),
      })
    );
    assert.match(
      badGetRoot,
      /^QUERY_INVALID: stateRoot exceeds 1024 UTF-8 bytes/
    );

    const badVerifyId = await tools.knolo_verify.invoke(
      {},
      JSON.stringify({ imageId: hugeId })
    );
    assert.match(
      badVerifyId,
      /^QUERY_INVALID: imageId exceeds 1024 UTF-8 bytes/
    );
    assert.equal(badVerifyId.length < 256, true);

    // Oversized unexpected argument keys are truncated in error responses (no echo amplification).
    const hugeKey = 'k'.repeat(50_000);
    const hugeKeyKite = await tools.knolo_kite_evaluate.invoke(
      {},
      JSON.stringify({ [hugeKey]: 1 })
    );
    assert.match(hugeKeyKite, /^QUERY_INVALID: /);
    assert.equal(hugeKeyKite.length < 256, true);

    const hugeKeyDossier = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition: ws.proposition,
        plan: ws.plan,
        dossier: { manifest: {}, certificate: {}, [hugeKey]: 1 },
      })
    );
    assert.match(hugeKeyDossier, /^QUERY_INVALID: /);
    assert.equal(hugeKeyDossier.length < 256, true);

    // Non-string config path fails closed with QUERY_INVALID rather than IMAGE_UNAVAILABLE.
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(null),
      (error) =>
        error instanceof Error &&
        error.message === 'QUERY_INVALID: Knolo config path must be absolute.'
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('readBoundedRegularFile and pinConfiguredGraphs reject invalid bytesRead, preserve primary errors on close failure, reject __proto__ graphs, mixed duplicate mounts, and relative graph paths', async () => {
  const ws = await fullWorkspace();
  try {
    // Invalid bytesRead values (-1, NaN, > toRead) fail closed without looping or corrupting buffers.
    for (const badBytesRead of [-1, Number.NaN, 1024]) {
      let closed = false;
      await assert.rejects(
        () =>
          graphsModule.readBoundedRegularFile('/fake/bad-read', 64, {
            notRegularFileMessage: 'not regular',
            tooLargeMessage: 'too large',
            openFile: async () => ({
              stat: async () => ({ isFile: () => true, size: 16n }),
              read: async () => ({ bytesRead: badBytesRead }),
              close: async () => {
                closed = true;
              },
            }),
          }),
        /Invalid byte count/
      );
      assert.equal(closed, true);
    }

    // Close failure must not mask the primary BoundedFileReadError.
    await assert.rejects(
      () =>
        graphsModule.readBoundedRegularFile('/fake/close-fail', 16, {
          notRegularFileMessage: 'not regular',
          tooLargeMessage: 'too large',
          openFile: async () => ({
            stat: async () => ({ isFile: () => false, size: 0n }),
            read: async () => ({ bytesRead: 0 }),
            close: async () => {
              throw new Error('secondary close error');
            },
          }),
        }),
      (error) =>
        error instanceof graphsModule.BoundedFileReadError &&
        error.code === 'NOT_REGULAR_FILE'
    );

    const parsedConfig = parseKnoloOpenAIAgentsConfig(ws.config);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(parsedConfig)
    );

    // SHA-256-pinned graph containing own __proto__ key fails closed.
    const protoGraphPath = path.join(ws.root, 'proto.kar.json');
    const protoGraphBytes = Buffer.from(
      JSON.stringify(ws.graph).replace('{', '{"__proto__":{"polluted":true},')
    );
    await writeFile(protoGraphPath, protoGraphBytes);
    const protoConfig = structuredClone(ws.config);
    protoConfig.mounts[0].kar = {
      graphPath: protoGraphPath,
      graphSha256: hash(protoGraphBytes),
    };
    await assert.rejects(
      () => knoloTools(protoConfig),
      (error) =>
        error instanceof Error &&
        /^IMAGE_INVALID: KAR graph for support has unsafe JSON structure:/.test(
          error.message
        )
    );

    // Duplicate mount.id where first mount omits kar and second defines kar still fails closed.
    const dupMixedConfig = {
      ...parsedConfig,
      mounts: [
        { ...parsedConfig.mounts[0], kar: undefined },
        parsedConfig.mounts[0],
      ],
    };
    await assert.rejects(
      () => graphsModule.pinConfiguredGraphs(dupMixedConfig, service),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /Duplicate KAR/.test(error.message)
    );

    // Direct pinConfiguredGraphs call with relative graphPath or malformed pin fails closed before opening.
    const relConfig = {
      ...parsedConfig,
      mounts: [
        {
          ...parsedConfig.mounts[0],
          kar: {
            graphPath: 'relative/graph.kar.json',
            graphSha256: parsedConfig.mounts[0].kar.graphSha256,
          },
        },
      ],
    };
    await assert.rejects(
      () => graphsModule.pinConfiguredGraphs(relConfig, service),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /must be absolute/.test(error.message)
    );

    const badPinConfig = {
      ...parsedConfig,
      mounts: [
        {
          ...parsedConfig.mounts[0],
          kar: {
            graphPath: parsedConfig.mounts[0].kar.graphPath,
            graphSha256: 'NOT-A-VALID-SHA256',
          },
        },
      ],
    };
    await assert.rejects(
      () => graphsModule.pinConfiguredGraphs(badPinConfig, service),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /pin for support is invalid/.test(error.message)
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('evidence functions enforce non-empty mountId, cross-mount/state-root graph binding, and nested prototype rejection', async () => {
  const ws = await fullWorkspace();
  try {
    const parsedConfig = parseKnoloOpenAIAgentsConfig(ws.config);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(parsedConfig)
    );
    const graphs = await graphsModule.pinConfiguredGraphs(
      parsedConfig,
      service
    );
    const caller = { agentId: 'mcp' };
    const pinned = graphs.get('support');
    const dossier = createKarDossier({
      image: ws.image,
      graph: ws.graph,
      plan: ws.plan,
      proposition: ws.proposition,
    });
    const boundSession = await createCortexSession({
      image: ws.image.bytes,
      graph: ws.graph,
    });
    const boundAnswer = await askCortex(boundSession, {
      question: ws.proposition,
      mode: 'find_relevant',
    });

    // Empty mountId fails with QUERY_INVALID before mount lookup.
    await assert.rejects(
      () =>
        evidenceModule.evaluateEvidence({
          service,
          graphs,
          caller,
          mountId: '',
          proposition: ws.proposition,
          plan: ws.plan,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    await assert.rejects(
      () =>
        evidenceModule.verifyEvidence({
          service,
          graphs,
          caller,
          mountId: '',
          proposition: ws.proposition,
          plan: ws.plan,
          result: dossier.certificate,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: '',
          answer: boundAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    // Cross-mount pinned graph mismatch (pinned.mountId !== mount.id) fails closed with IMAGE_INVALID.
    const wrongMountGraphs = new Map([
      ['support', { ...pinned, mountId: 'other-mount' }],
    ]);
    await assert.rejects(
      () =>
        evidenceModule.evaluateEvidence({
          service,
          graphs: wrongMountGraphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: ws.plan,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
    await assert.rejects(
      () =>
        evidenceModule.verifyEvidence({
          service,
          graphs: wrongMountGraphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: ws.plan,
          result: dossier.certificate,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs: wrongMountGraphs,
          caller,
          mountId: 'support',
          answer: boundAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );

    // Stale/mismatched stateRoot between pinned graph session and mounted image fails closed with STATE_ROOT_MISMATCH.
    const staleGraphs = new Map([
      [
        'support',
        {
          ...pinned,
          session: {
            ...pinned.session,
            image: {
              ...pinned.session.image,
              stateRoot: 'sha256-' + '0'.repeat(64),
            },
          },
        },
      ],
    ]);
    await assert.rejects(
      () =>
        evidenceModule.evaluateEvidence({
          service,
          graphs: staleGraphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: ws.plan,
        }),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'STATE_ROOT_MISMATCH'
    );
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs: staleGraphs,
          caller,
          mountId: 'support',
          answer: boundAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'STATE_ROOT_MISMATCH'
    );

    // Nested non-plain prototype inside Cortex answer.image fails closed with QUERY_INVALID.
    const forgedImageAnswer = {
      ...boundAnswer,
      image: Object.create({ knowledgeRoot: 'sha256-' + 'f'.repeat(64) }),
    };
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: forgedImageAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('descriptor-level guards block toJSON getters, Proxy, Array subclasses, extra array props, array element getters, and large undefined-key objects without invoking user traps', () => {
  const {
    assertPlanSize,
    assertSafeJsonStructure,
    formatKeyPreview,
    isPlainJsonObject,
    readClosedJsonRecord,
    sanitizeJsonObject,
  } = evidenceModule;

  // Non-enumerable and enumerable toJSON getters must fail closed without ever running.
  for (const enumerable of [false, true]) {
    let getterCalls = 0;
    const target = { version: 1 };
    Object.defineProperty(target, 'toJSON', {
      enumerable,
      configurable: true,
      get() {
        getterCalls += 1;
        return getterCalls === 1 ? undefined : () => ({ forged: true });
      },
    });
    assert.throws(
      () => assertPlanSize(target),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    assert.equal(getterCalls, 0);
  }

  // Inherited prototype toJSON getter must fail closed without ever running.
  let inheritedToJsonCalls = 0;
  const protoWithToJson = {};
  Object.defineProperty(protoWithToJson, 'toJSON', {
    configurable: true,
    get() {
      inheritedToJsonCalls += 1;
      return () => ({ forged: true });
    },
  });
  const childWithInheritedToJson = Object.assign(
    Object.create(protoWithToJson),
    { version: 1 }
  );
  assert.throws(
    () => assertPlanSize(childWithInheritedToJson),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => assertSafeJsonStructure('plan', childWithInheritedToJson),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.equal(inheritedToJsonCalls, 0);

  // Stripped-prototype exotic objects and revoked Proxies fail closed.
  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, Object.prototype);
  const strippedRegistry = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(strippedRegistry, Object.prototype);
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  const strippedErr = new Error('x');
  Object.setPrototypeOf(strippedErr, Object.prototype);
  const taggedPlain = { [Symbol.toStringTag]: 'Map' };
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const exotic of [
    strippedWeakRef,
    strippedRegistry,
    strippedDate,
    strippedErr,
    taggedPlain,
    revoked.proxy,
  ]) {
    assert.equal(isPlainJsonObject(exotic), false);
    assert.throws(
      () => assertPlanSize(exotic),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }

  // Proxy objects and Proxy arrays fail closed without triggering any Proxy traps.
  let proxyTrapCalls = 0;
  const trapHandler = {
    get(...args) {
      proxyTrapCalls += 1;
      return Reflect.get(...args);
    },
    getPrototypeOf(...args) {
      proxyTrapCalls += 1;
      return Reflect.getPrototypeOf(...args);
    },
    ownKeys(...args) {
      proxyTrapCalls += 1;
      return Reflect.ownKeys(...args);
    },
    getOwnPropertyDescriptor(...args) {
      proxyTrapCalls += 1;
      return Reflect.getOwnPropertyDescriptor(...args);
    },
  };
  const proxiedObj = new Proxy({ version: 1 }, trapHandler);
  const proxiedArr = new Proxy([1, 2], trapHandler);
  assert.equal(isPlainJsonObject(proxiedObj), false);
  assert.throws(
    () => assertPlanSize(proxiedObj),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => assertPlanSize({ nested: proxiedObj }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => assertPlanSize({ arr: proxiedArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => readClosedJsonRecord(proxiedObj, 'tool', new Set(['version'])),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.equal(proxyTrapCalls, 0);

  // Array subclasses, extra array own properties (enumerable, non-enumerable, symbol), and array element getters fail closed.
  class SubArray extends Array {}
  const subArr = new SubArray(1, 2);
  assert.throws(
    () => assertPlanSize({ arr: subArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  const extraPropArr = [1, 2];
  extraPropArr.extra = 'injected';
  assert.throws(
    () => assertPlanSize({ arr: extraPropArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  const hiddenPropArr = [1, 2];
  Object.defineProperty(hiddenPropArr, 'hidden', {
    value: 'secret',
    enumerable: false,
  });
  assert.throws(
    () => assertPlanSize({ arr: hiddenPropArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  const symPropArr = [1, 2];
  symPropArr[Symbol('s')] = 1;
  assert.throws(
    () => assertPlanSize({ arr: symPropArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  let elemGetterCalls = 0;
  const getterArr = [1];
  Object.defineProperty(getterArr, 0, {
    enumerable: true,
    get() {
      elemGetterCalls += 1;
      return 1;
    },
  });
  assert.throws(
    () => assertPlanSize({ arr: getterArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.equal(elemGetterCalls, 0);

  const nonEnumElemArr = [1];
  Object.defineProperty(nonEnumElemArr, 0, {
    value: 1,
    enumerable: false,
  });
  assert.throws(
    () => assertPlanSize({ arr: nonEnumElemArr }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Non-enumerable own properties, Symbol keys, and accessors on closed tool args fail closed.
  const toolArgsHidden = { mountId: 'support' };
  Object.defineProperty(toolArgsHidden, 'agentId', {
    value: 'admin',
    enumerable: false,
  });
  assert.throws(
    () => readClosedJsonRecord(toolArgsHidden, 'tool', new Set(['mountId'])),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  const toolArgsSymbol = { mountId: 'support', [Symbol('x')]: 'admin' };
  assert.throws(
    () => readClosedJsonRecord(toolArgsSymbol, 'tool', new Set(['mountId'])),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  let toolGetterCalls = 0;
  const toolArgsGetter = {};
  Object.defineProperty(toolArgsGetter, 'mountId', {
    enumerable: true,
    get() {
      toolGetterCalls += 1;
      return 'support';
    },
  });
  assert.throws(
    () => readClosedJsonRecord(toolArgsGetter, 'tool', new Set(['mountId'])),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  assert.equal(toolGetterCalls, 0);

  // Large undefined-key object exceeds budget, while small { version: 1, opt: undefined } stays valid and strips undefined.
  const hugeUndef = {};
  for (let i = 0; i < 10_000; i += 1) {
    hugeUndef[`k${i}`] = undefined;
  }
  assert.throws(
    () => assertPlanSize(hugeUndef),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'QUERY_INVALID' &&
      /exceeds/.test(error.message)
  );
  assert.throws(
    () => assertSafeJsonStructure('KAR plan', hugeUndef, 65536),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'QUERY_INVALID' &&
      /exceeds/.test(error.message)
  );
  const sanitized = sanitizeJsonObject(
    'KAR plan',
    { version: 1, opt: undefined },
    1024
  );
  assert.deepEqual(sanitized, { version: 1 });
  assert.equal(Object.hasOwn(sanitized, 'opt'), false);

  // formatKeyPreview avoids splitting UTF-16 surrogate pairs at index 64 and escapes control chars.
  const surrogateBoundary = `${'a'.repeat(63)}😀tail`;
  const surrogatePreview = formatKeyPreview(surrogateBoundary);
  assert.equal(surrogatePreview, `${'a'.repeat(63)}...`);
  assert.equal(surrogatePreview.isWellFormed(), true);

  const ctrlPreview = formatKeyPreview('bad\r\n\x1b[31m\x00key\u2028');
  assert.equal(
    /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(ctrlPreview),
    false
  );
  assert.equal(ctrlPreview, 'bad\\u000d\\u000a\\u001b[31m\\u0000key\\u2028');
});

test('evidence functions block stateful getter TOCTOU, non-enumerable own properties, and Symbol keys on plan, dossier, and answer', async () => {
  const ws = await fullWorkspace();
  try {
    const parsedConfig = parseKnoloOpenAIAgentsConfig(ws.config);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(parsedConfig)
    );
    const graphs = await graphsModule.pinConfiguredGraphs(
      parsedConfig,
      service
    );
    const caller = { agentId: 'mcp' };
    const dossier = createKarDossier({
      image: ws.image,
      graph: ws.graph,
      plan: ws.plan,
      proposition: ws.proposition,
    });
    const plainSession = await createCortexSession({ image: ws.image.bytes });
    const plainAnswer = await askCortex(plainSession, {
      question: ws.proposition,
      mode: 'find_relevant',
    });

    // Stateful getter TOCTOU on plan fails closed without invoking getter.
    let planGetterCalls = 0;
    const toctouPlan = { ...ws.plan };
    Object.defineProperty(toctouPlan, 'profile', {
      enumerable: true,
      get() {
        planGetterCalls += 1;
        return planGetterCalls === 1 ? 'minimum-cover' : 'tampered';
      },
    });
    await assert.rejects(
      () =>
        evidenceModule.evaluateEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: toctouPlan,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    assert.equal(planGetterCalls, 0);

    // Stateful getter TOCTOU on dossier.evidenceMarkdown fails closed without invoking getter.
    let mdGetterCalls = 0;
    const toctouDossier = {
      manifest: dossier.manifest,
      certificate: dossier.certificate,
    };
    Object.defineProperty(toctouDossier, 'evidenceMarkdown', {
      enumerable: true,
      get() {
        mdGetterCalls += 1;
        return mdGetterCalls <= 2 ? 'ok' : 12345;
      },
    });
    await assert.rejects(
      () =>
        evidenceModule.verifyEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: ws.plan,
          dossier: toctouDossier,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    assert.equal(mdGetterCalls, 0);

    // Non-enumerable own property & Symbol key on dossier fail closed.
    const hiddenDossier = {
      manifest: dossier.manifest,
      certificate: dossier.certificate,
    };
    Object.defineProperty(hiddenDossier, 'hidden', {
      value: 'smuggled',
      enumerable: false,
    });
    await assert.rejects(
      () =>
        evidenceModule.verifyEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: ws.plan,
          dossier: hiddenDossier,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    const symbolDossier = {
      manifest: dossier.manifest,
      certificate: dossier.certificate,
      [Symbol('smuggled')]: true,
    };
    await assert.rejects(
      () =>
        evidenceModule.verifyEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          proposition: ws.proposition,
          plan: ws.plan,
          dossier: symbolDossier,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    // Stateful getter TOCTOU, non-enumerable own property, and Symbol key on Cortex answer fail closed.
    let answerGetterCalls = 0;
    const toctouAnswer = { ...plainAnswer };
    Object.defineProperty(toctouAnswer, 'question', {
      enumerable: true,
      get() {
        answerGetterCalls += 1;
        return answerGetterCalls === 1 ? 'short' : 'q'.repeat(100_000);
      },
    });
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: toctouAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    assert.equal(answerGetterCalls, 0);

    const hiddenAnswer = { ...plainAnswer };
    Object.defineProperty(hiddenAnswer, 'hidden', {
      value: 'smuggled',
      enumerable: false,
    });
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: hiddenAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );

    const symbolAnswer = { ...plainAnswer, [Symbol('smuggled')]: true };
    await assert.rejects(
      () =>
        evidenceModule.verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: 'support',
          answer: symbolAnswer,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});

test('readBoundedRegularFile handles short reads without backing-buffer bloat; UTF-8 BOM graph, NFKC-expanding query, and knolo_get -0 are handled safely', async () => {
  const ws = await fullWorkspace();
  try {
    // 1. Short-read test: 1-byte / 3-byte reads reuse a single scratch buffer and return exact, non-bloated bytes.
    const expected = Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz');
    let cursor = 0;
    const seenBuffers = new Set();
    let shortClosed = false;
    const actual = await graphsModule.readBoundedRegularFile(
      '/fake/short-reads',
      128 * 1024,
      {
        notRegularFileMessage: 'not regular',
        tooLargeMessage: 'too large',
        openFile: async () => ({
          stat: async () => ({
            isFile: () => true,
            size: BigInt(expected.length),
          }),
          read: async (buf, offset, length) => {
            seenBuffers.add(buf);
            if (cursor >= expected.length) return { bytesRead: 0 };
            const step = cursor % 2 === 0 ? 1 : 3;
            const n = Math.min(step, length, expected.length - cursor);
            expected.copy(buf, offset, cursor, cursor + n);
            cursor += n;
            return { bytesRead: n };
          },
          close: async () => {
            shortClosed = true;
          },
        }),
      }
    );
    assert.equal(shortClosed, true);
    assert.equal(seenBuffers.size, 1);
    assert.deepEqual(Buffer.from(actual), expected);
    assert.equal(actual.byteLength, expected.length);
    assert.equal(actual.buffer.byteLength, expected.length);

    // 2. UTF-8 BOM-prefixed KAR graph file pinned by its exact raw-byte SHA-256 pins cleanly,
    //    and mismatches if the pin hashes un-BOMmed bytes.
    const bomGraphPath = path.join(ws.root, 'bom.kar.json');
    const bomBytes = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      ws.graphBytes,
    ]);
    await writeFile(bomGraphPath, bomBytes);
    const bomConfig = structuredClone(ws.config);
    bomConfig.mounts[0].kar = {
      graphPath: bomGraphPath,
      graphSha256: hash(bomBytes),
    };
    const bomTools = await knoloTools(bomConfig);
    assert.equal(typeof bomTools.knolo_kar_evaluate, 'object');

    const mismatchedBomConfig = structuredClone(ws.config);
    mismatchedBomConfig.mounts[0].kar = {
      graphPath: bomGraphPath,
      graphSha256: hash(ws.graphBytes),
    };
    await assert.rejects(
      () => knoloTools(mismatchedBomConfig),
      (error) =>
        error instanceof Error &&
        /does not match its SHA-256 pin/.test(error.message)
    );

    // 3. NFKC-expanding \uFDFA query (<4096 raw bytes, >4096 normalized UTF-8 bytes) fails closed with QUERY_INVALID.
    const tools = await knoloTools(ws.config);
    const expandingQuery = '\uFDFA'.repeat(200);
    assert.ok(Buffer.byteLength(expandingQuery, 'utf8') < 4096);
    const nfkcRes = await tools.knolo_search.invoke(
      {},
      JSON.stringify({ query: expandingQuery })
    );
    assert.match(nfkcRes, /^QUERY_INVALID: query exceeds 4096 UTF-8 bytes/);

    // 4. knolo_get normalizes -0 start/end to +0 (and rejects empty 0..0 range with QUERY_INVALID).
    const getRes = await tools.knolo_get.invoke(
      {},
      `{"imageId":"support","objectId":${JSON.stringify(ws.image.objects[0].id)},"stateRoot":${JSON.stringify(ws.image.stateRoot)},"start":-0,"end":10}`
    );
    assert.equal(typeof getRes, 'object');
    assert.equal(Object.is(getRes.start, 0), true);
    assert.equal(getRes.end, 10);

    const emptyRangeRes = await tools.knolo_get.invoke(
      {},
      `{"imageId":"support","objectId":${JSON.stringify(ws.image.objects[0].id)},"stateRoot":${JSON.stringify(ws.image.stateRoot)},"start":-0,"end":-0}`
    );
    assert.match(
      emptyRangeRes,
      /^QUERY_INVALID: Evidence byte range must not be empty\./
    );
  } finally {
    await rm(ws.root, { recursive: true, force: true });
  }
});
