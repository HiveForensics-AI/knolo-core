import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { asSchema } from 'ai';
import { knoloTools } from '../dist/index.js';

const withProto = (obj, val = { injected: true }) => {
  const raw = JSON.stringify(obj);
  return JSON.parse(
    raw === '{}'
      ? `{"__proto__":${JSON.stringify(val)}}`
      : `${raw.slice(0, -1)},"__proto__":${JSON.stringify(val)}}`
  );
};

const executeOptions = { toolCallId: 'proto-key-test', messages: [] };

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

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makePlan() {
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

test('KITE, KAR, and Cortex AI SDK tool schemas reject top-level and nested own __proto__ keys instead of stripping them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-ai-sdk-proto-'));
  const policy = { version: 1, default: 'allow', rules: [] };
  const image = createKnowledgeImageV5({
    actor: 'kar-v1-support',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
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

  const imagePath = join(root, 'support.v5');
  const policyPath = join(root, 'policy.json');
  const graphPath = join(root, 'support.kar.json');
  const auditDir = join(root, 'audit');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);

  const base = new URL('../../../examples/kite-policy/', import.meta.url);
  const readJson = async (name) =>
    JSON.parse(await readFile(new URL(name, base), 'utf8'));
  const [contract, rules, completeness] = await Promise.all(
    ['contract.json', 'rules.json', 'completeness.json'].map(readJson)
  );

  try {
    const tools = await knoloTools({
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'support',
          path: imagePath,
          sha256: sha256(image.bytes),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['mcp'],
          principal: 'agent:mcp',
          kar: { graphPath, graphSha256: sha256(graphBytes) },
          kite: {},
        },
      ],
    });

    const kiteVerifyJson = await asSchema(tools.knolo_kite_verify.inputSchema)
      .jsonSchema;
    const karVerifyJson = await asSchema(tools.knolo_kar_verify.inputSchema)
      .jsonSchema;
    const cortexVerifyJson = await asSchema(
      tools.knolo_cortex_verify.inputSchema
    ).jsonSchema;
    assert.equal(kiteVerifyJson.properties.certificate.type, 'object');
    assert.equal(kiteVerifyJson.properties.contract.type, 'object');
    assert.equal(karVerifyJson.properties.plan.type, 'object');
    assert.equal(karVerifyJson.properties.result.type, 'object');
    assert.equal(karVerifyJson.properties.dossier.type, 'object');
    assert.equal(cortexVerifyJson.properties.answer.type, 'object');

    const kiteBase = {
      mountId: 'support',
      contract,
      rules,
      completeness,
      asOf: '2026-11-10',
    };
    const validKiteEval = await asSchema(
      tools.knolo_kite_evaluate.inputSchema
    ).validate(kiteBase);
    assert.equal(validKiteEval.success, true);
    const kiteEv = await tools.knolo_kite_evaluate.execute(
      validKiteEval.value,
      executeOptions
    );
    const validKiteVerify = await asSchema(
      tools.knolo_kite_verify.inputSchema
    ).validate({ ...kiteBase, certificate: kiteEv.certificate });
    assert.equal(validKiteVerify.success, true);
    const kiteVerified = await tools.knolo_kite_verify.execute(
      validKiteVerify.value,
      executeOptions
    );
    assert.equal(kiteVerified.ok, true);

    const plan = makePlan();
    const proposition = 'What evidence supports cancellation?';
    const karSession = createKarSession({ image, graph: compiled.sidecar });
    const evaluation = evaluateKar(karSession, { proposition, plan });
    const rawDossier = createKarDossier({
      image,
      graph: compiled.sidecar,
      plan,
      proposition,
    });
    const dossier = {
      manifest: rawDossier.manifest,
      certificate: rawDossier.certificate,
      evaluation: rawDossier.evaluation,
      evidenceMarkdown: renderKarDossier(rawDossier),
    };
    const cortexSession = await createCortexSession({
      image: image.bytes,
      graph: compiled.sidecar,
      plan,
    });
    const answer = await askCortex(cortexSession, {
      question: 'cancel',
      mode: 'find_relevant',
    });

    const validKarResult = await asSchema(
      tools.knolo_kar_verify.inputSchema
    ).validate({
      mountId: 'support',
      proposition,
      plan,
      result: evaluation,
    });
    assert.equal(validKarResult.success, true);
    assert.equal(
      (
        await tools.knolo_kar_verify.execute(
          validKarResult.value,
          executeOptions
        )
      ).ok,
      true
    );

    const validKarDossier = await asSchema(
      tools.knolo_kar_verify.inputSchema
    ).validate({
      mountId: 'support',
      proposition,
      plan,
      dossier,
    });
    assert.equal(validKarDossier.success, true);
    assert.equal(
      (
        await tools.knolo_kar_verify.execute(
          validKarDossier.value,
          executeOptions
        )
      ).ok,
      true
    );

    const validCortex = await asSchema(
      tools.knolo_cortex_verify.inputSchema
    ).validate({ mountId: 'support', answer });
    assert.equal(validCortex.success, true);
    assert.equal(
      (
        await tools.knolo_cortex_verify.execute(
          validCortex.value,
          executeOptions
        )
      ).ok,
      true
    );

    const receiptsBefore = (await readdir(auditDir)).length;
    const changes = { format: 'knolo-kite-changes-1', changes: [] };
    const graph = { semanticRoot: `sha256-${'0'.repeat(64)}` };

    const nestedKiteContract = structuredClone(contract);
    nestedKiteContract.obligations[0] = withProto(
      nestedKiteContract.obligations[0]
    );
    const nestedKiteRules = structuredClone(rules);
    nestedKiteRules.conflicts[0] = withProto(nestedKiteRules.conflicts[0]);
    const nestedKiteCert = {
      ...structuredClone(kiteEv.certificate),
      witness: withProto({ changeId: 'c1' }),
    };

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

    const nestedCortexReceipt = structuredClone(answer);
    nestedCortexReceipt.receipt = withProto(nestedCortexReceipt.receipt);

    const cyclicPlan = structuredClone(plan);
    cyclicPlan.self = cyclicPlan;
    const cyclicCheck = await asSchema(
      tools.knolo_kar_evaluate.inputSchema
    ).validate({ mountId: 'support', proposition, plan: cyclicPlan });
    assert.equal(cyclicCheck.success, true);

    const tamperedCases = [
      [
        'knolo_kite_evaluate',
        'contract',
        { ...kiteBase, contract: withProto(contract, null) },
      ],
      [
        'knolo_kite_evaluate',
        'nested contract.obligations[0]',
        { ...kiteBase, contract: nestedKiteContract },
      ],
      [
        'knolo_kite_evaluate',
        'rules',
        { ...kiteBase, rules: withProto(rules) },
      ],
      [
        'knolo_kite_evaluate',
        'nested rules.conflicts[0]',
        { ...kiteBase, rules: nestedKiteRules },
      ],
      [
        'knolo_kite_evaluate',
        'completeness',
        { ...kiteBase, completeness: withProto(completeness) },
      ],
      [
        'knolo_kite_evaluate',
        'changes',
        { ...kiteBase, changes: withProto(changes) },
      ],
      [
        'knolo_kite_evaluate',
        'bounds',
        { ...kiteBase, bounds: withProto({ maxWorlds: 8 }) },
      ],
      [
        'knolo_kite_evaluate',
        'graph',
        { ...kiteBase, graph: withProto(graph) },
      ],
      [
        'knolo_kite_verify',
        'certificate',
        { ...kiteBase, certificate: withProto(kiteEv.certificate) },
      ],
      [
        'knolo_kite_verify',
        'nested certificate.witness',
        { ...kiteBase, certificate: nestedKiteCert },
      ],
      [
        'knolo_kar_evaluate',
        'plan',
        { mountId: 'support', proposition, plan: withProto(plan) },
      ],
      [
        'knolo_kar_evaluate',
        'nested plan.bounds',
        { mountId: 'support', proposition, plan: nestedPlanBounds },
      ],
      [
        'knolo_kar_evaluate',
        'sparse array plan.anchor.witness',
        { mountId: 'support', proposition, plan: nestedPlanWitness },
      ],
      [
        'knolo_kar_verify',
        'plan',
        {
          mountId: 'support',
          proposition,
          plan: withProto(plan, null),
          result: evaluation,
        },
      ],
      [
        'knolo_kar_verify',
        'result',
        {
          mountId: 'support',
          proposition,
          plan,
          result: withProto(evaluation),
        },
      ],
      [
        'knolo_kar_verify',
        'nested result.certificate.roots',
        {
          mountId: 'support',
          proposition,
          plan,
          result: nestedResultCert,
        },
      ],
      [
        'knolo_kar_verify',
        'dossier',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: withProto(dossier),
        },
      ],
      [
        'knolo_kar_verify',
        'dossier.manifest',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: { ...dossier, manifest: withProto(dossier.manifest) },
        },
      ],
      [
        'knolo_kar_verify',
        'nested dossier.certificate.roots',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: { ...dossier, certificate: nestedDossierCert },
        },
      ],
      [
        'knolo_kar_verify',
        'dossier.evaluation',
        {
          mountId: 'support',
          proposition,
          plan,
          dossier: { ...dossier, evaluation: withProto(dossier.evaluation) },
        },
      ],
      [
        'knolo_cortex_verify',
        'answer',
        { mountId: 'support', answer: withProto(answer) },
      ],
      [
        'knolo_cortex_verify',
        'nested answer.receipt',
        { mountId: 'support', answer: nestedCortexReceipt },
      ],
    ];

    for (const [toolName, field, input] of tamperedCases) {
      const checked = await asSchema(tools[toolName].inputSchema).validate(
        input
      );
      assert.equal(checked.success, false, `${toolName}:${field}`);
      assert.match(String(checked.error), /__proto__/, `${toolName}:${field}`);
    }
    assert.equal((await readdir(auditDir)).length, receiptsBefore);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
