import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { askCortex, createCortexSession } from '@knolo/core/cortex';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  renderKarDossier,
  verifyKar,
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../dist/index.js';

const encoder = new TextEncoder();

const withProto = (obj, val = { injected: true }) =>
  JSON.parse(
    `${JSON.stringify(obj).slice(0, -1)},"__proto__":${JSON.stringify(val)}}`
  );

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

function makeSupportPlan() {
  return {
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
}

test('KAR and Cortex MCP tools reject top-level and nested own __proto__ keys instead of stripping them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-kar-proto-'));
  const policy = { version: 1, default: 'allow', rules: [] };
  const image = createKnowledgeImageV5({
    actor: 'kar-proto-test',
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
  const parsed = parseCegSource(supportSource);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);

  const imgPath = join(root, 'support.v5');
  const polPath = join(root, 'policy.json');
  const graphPath = join(root, 'support.kar.json');
  const auditDir = join(root, 'audit');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imgPath, image.bytes);
  await writeFile(polPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);

  const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const mount = {
    id: 'support',
    path: imgPath,
    sha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    policyPath: polPath,
    agents: ['mcp'],
    principal: 'mcp:reader',
    kar: { graphPath, graphSha256: sha256(graphBytes) },
  };
  const { server } = await createKnoloMcp({
    agentId: 'mcp',
    auditDir,
    mounts: [mount],
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'kar-proto-test', version: '1.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  const call = (name, args) => client.callTool({ name, arguments: args });

  try {
    const { tools } = await client.listTools();
    const evalTool = tools.find((t) => t.name === 'knolo_kar_evaluate');
    const verifyTool = tools.find((t) => t.name === 'knolo_kar_verify');
    const cortexTool = tools.find((t) => t.name === 'knolo_cortex_verify');
    assert.equal(evalTool.inputSchema.properties.plan.type, 'object');
    assert.equal(verifyTool.inputSchema.properties.plan.type, 'object');
    assert.ok(Array.isArray(verifyTool.inputSchema.properties.result.anyOf));
    assert.ok(Array.isArray(verifyTool.inputSchema.properties.dossier.anyOf));
    assert.equal(cortexTool.inputSchema.properties.answer.type, 'object');

    const proposition = 'What evidence supports cancellation?';
    const plan = makeSupportPlan();
    const karSession = createKarSession({ image, graph: compiled.sidecar });
    const evaluation = evaluateKar(karSession, { proposition, plan });
    const dossier = createKarDossier({
      image,
      graph: compiled.sidecar,
      plan,
      proposition,
    });
    const evidenceMarkdown = renderKarDossier(dossier);
    const cortexSession = await createCortexSession({ image: image.bytes });
    const cortexAnswer = await askCortex(cortexSession, {
      question: 'cancel',
      mode: 'find_relevant',
    });

    // Core verifyKar rejects an own __proto__ key on a raw KAR certificate;
    // MCP schema parsing must not strip that key and turn it into ok: true.
    const poisonedCertificate = withProto(evaluation.certificate);
    const directVerdict = verifyKar({
      image,
      graph: compiled.sidecar,
      proposition,
      plan,
      result: poisonedCertificate,
    });
    assert.equal(directVerdict.ok, false);
    assert.equal(directVerdict.code, 'KAR_RESULT_MISMATCH');

    // Valid baseline calls (including explicit null optionals) succeed.
    const baseEval = await call('knolo_kar_evaluate', {
      mountId: 'support',
      proposition,
      plan,
    });
    assert.equal(baseEval.structuredContent.status, 'SATISFIED');

    const baseVerifyResult = await call('knolo_kar_verify', {
      mountId: 'support',
      proposition,
      plan,
      result: evaluation.certificate,
      dossier: null,
    });
    assert.equal(baseVerifyResult.structuredContent.ok, true);

    const baseVerifyDossier = await call('knolo_kar_verify', {
      mountId: 'support',
      proposition,
      plan,
      result: null,
      dossier: {
        manifest: dossier.manifest,
        certificate: dossier.certificate,
        evaluation: null,
        evidenceMarkdown: null,
      },
    });
    assert.equal(baseVerifyDossier.structuredContent.ok, true);

    const baseCortex = await call('knolo_cortex_verify', {
      mountId: 'support',
      question: 'cancel',
      answer: cortexAnswer,
    });
    assert.equal(baseCortex.structuredContent.ok, true);

    const receiptsBefore = (await readdir(auditDir)).length;

    const nestedPlanBounds = structuredClone(plan);
    nestedPlanBounds.bounds = withProto(nestedPlanBounds.bounds);

    const nestedPlanWitness = structuredClone(plan);
    nestedPlanWitness.anchor.witness = [
      ,
      withProto(nestedPlanWitness.anchor.witness[0]),
    ];

    const nestedResultCert = structuredClone(evaluation);
    nestedResultCert.certificate.roots = withProto(
      nestedResultCert.certificate.roots
    );

    const nestedDossierCert = structuredClone(dossier.certificate);
    nestedDossierCert.roots = withProto(nestedDossierCert.roots);

    const nestedCortexReceipt = structuredClone(cortexAnswer);
    nestedCortexReceipt.receipt = withProto(nestedCortexReceipt.receipt);

    const baseDossier = {
      manifest: dossier.manifest,
      certificate: dossier.certificate,
      evaluation: dossier.evaluation,
      evidenceMarkdown,
    };

    const rejectedCalls = [
      [
        'knolo_kar_evaluate',
        'top-level plan',
        { mountId: 'support', proposition, plan: withProto(plan, null) },
      ],
      [
        'knolo_kar_evaluate',
        'nested plan.bounds',
        { mountId: 'support', proposition, plan: nestedPlanBounds },
      ],
      [
        'knolo_kar_evaluate',
        'sparse array witness',
        { mountId: 'support', proposition, plan: nestedPlanWitness },
      ],
      [
        'knolo_kar_verify',
        'top-level plan',
        {
          mountId: 'support',
          proposition,
          plan: withProto(plan),
          result: evaluation,
        },
      ],
      [
        'knolo_kar_verify',
        'raw certificate result',
        {
          mountId: 'support',
          proposition,
          plan,
          result: poisonedCertificate,
        },
      ],
      [
        'knolo_kar_verify',
        'nested result.certificate.roots',
        { mountId: 'support', proposition, plan, result: nestedResultCert },
      ],
      [
        'knolo_kar_verify',
        'top-level dossier',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: withProto(baseDossier),
        },
      ],
      [
        'knolo_kar_verify',
        'dossier.manifest',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: { ...baseDossier, manifest: withProto(dossier.manifest) },
        },
      ],
      [
        'knolo_kar_verify',
        'nested dossier.certificate.roots',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: { ...baseDossier, certificate: nestedDossierCert },
        },
      ],
      [
        'knolo_kar_verify',
        'dossier.evaluation',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: {
            ...baseDossier,
            evaluation: withProto(dossier.evaluation),
          },
        },
      ],
      [
        'knolo_cortex_verify',
        'top-level answer',
        {
          mountId: 'support',
          question: 'cancel',
          answer: withProto(cortexAnswer),
        },
      ],
      [
        'knolo_cortex_verify',
        'nested answer.receipt',
        {
          mountId: 'support',
          question: 'cancel',
          answer: nestedCortexReceipt,
        },
      ],
    ];

    for (const [tool, label, args] of rejectedCalls) {
      const res = await call(tool, args);
      assert.equal(res.isError, true, `${tool} (${label}) should fail`);
      assert.equal(res.structuredContent, undefined, `${tool} (${label})`);
      assert.match(res.content[0].text, /__proto__/, `${tool} (${label})`);
    }

    assert.equal((await readdir(auditDir)).length, receiptsBefore);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});
