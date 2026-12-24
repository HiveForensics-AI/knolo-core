import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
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
import { verifyCortexEvidence, verifyEvidence } from '../dist/evidence.js';
import { knoloTools } from '../dist/index.js';

const encoder = new TextEncoder();

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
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

function supportPlan() {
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

test('verifyCortexEvidence ignores inherited graph-binding fields and inherited question', async () => {
  const pinnedSha = 'c'.repeat(64);
  const policy = { version: 1, default: 'allow', rules: [] };
  const image = createKnowledgeImageV5({
    actor: 'cortex-own-props',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The customer may cancel within 30 days.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const cortexSession = await createCortexSession({ image: image.bytes });
  const validTrace = await askCortex(cortexSession, {
    question: 'cancel',
    mode: 'find_relevant',
  });

  const graphs = new Map([
    [
      'docs',
      {
        graphSha256: pinnedSha,
        graph: { version: 'kar-1', nodes: [], edges: [] },
      },
    ],
  ]);

  const recorded = [];
  const service = {
    readAuthorizedMount() {
      return {
        id: 'docs',
        byteSha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        image,
      };
    },
    async writeEvidenceReceipt(record) {
      recorded.push(record);
      return { receiptId: `er_${recorded.length}` };
    },
  };

  // Own valid trace verifies without binding an unreferenced graph.
  const validOut = await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: validTrace,
  });
  assert.equal(validOut.ok, true);
  assert.equal(recorded[0].graphSha256, null);

  // Empty object inheriting a valid Cortex trace on its prototype must not
  // supply trace.question via prototype lookup when question is omitted.
  const protoInheritedTrace = Object.create(validTrace);
  const protoOut = await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: protoInheritedTrace,
  });
  assert.equal(protoOut.ok, false);
  assert.ok(
    protoOut.code === 'CORTEX_TRACE_INVALID' ||
      protoOut.code === 'CORTEX_ROOT_MISMATCH',
    `unexpected code: ${protoOut.code}`
  );

  const inheritedGraphBinding = Object.create({
    karEvaluations: [{ claimId: 'c1' }],
    image: { knowledgeRoot: 'sha256-inherited' },
  });
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: inheritedGraphBinding,
  });
  assert.equal(recorded[2].graphSha256, null);

  const inheritedKnowledgeRoot = {
    image: Object.create({ knowledgeRoot: 'sha256-inherited' }),
  };
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: inheritedKnowledgeRoot,
  });
  assert.equal(recorded[3].graphSha256, null);

  const ownGraphBinding = {
    image: { knowledgeRoot: 'sha256-own' },
  };
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: ownGraphBinding,
  });
  assert.equal(recorded[4].graphSha256, pinnedSha);
});

test('knolo_kar_verify treats null dossier optionals as omitted and rejects non-string evidenceMarkdown', async () => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-openai-agents-dossier-')
  );
  const policy = {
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
  const image = createKnowledgeImageV5({
    actor: 'kar-dossier-test',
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

  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  const graphPath = path.join(root, 'support.kar.json');
  const auditDir = path.join(root, 'audit');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);

  const proposition = 'What evidence supports cancellation?';
  const plan = supportPlan();
  const dossier = createKarDossier({
    image,
    graph: compiled.sidecar,
    plan,
    proposition,
  });
  const evidenceMarkdown = renderKarDossier(dossier);

  const tools = await knoloTools({
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kar: { graphPath, graphSha256: hash(graphBytes) },
      },
    ],
  });

  try {
    const fullVerdict = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition,
        plan,
        result: null,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          evaluation: dossier.evaluation,
          evidenceMarkdown,
        },
      })
    );
    assert.equal(fullVerdict.ok, true);
    assert.equal(fullVerdict.code, 'VERIFIED');

    const nullOptionalsVerdict = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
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
      })
    );
    assert.equal(nullOptionalsVerdict.ok, true);
    assert.equal(nullOptionalsVerdict.code, 'VERIFIED');

    const receiptsBefore = (await readdir(auditDir)).length;
    const badMarkdown = await tools.knolo_kar_verify.invoke(
      {},
      JSON.stringify({
        mountId: 'support',
        proposition,
        plan,
        result: null,
        dossier: {
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          evaluation: null,
          evidenceMarkdown: 123,
        },
      })
    );
    assert.match(badMarkdown, /^QUERY_INVALID: /);
    assert.equal((await readdir(auditDir)).length, receiptsBefore);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyEvidence rejects non-object and revoked-Proxy dossiers with QUERY_INVALID before reading own fields', async () => {
  const { proxy: revokedDossier, revoke } = Proxy.revocable({}, {});
  revoke();

  let serviceCalled = false;
  const service = {
    readAuthorizedMount() {
      serviceCalled = true;
      throw new Error('should not read mount');
    },
    writeEvidenceReceipt() {
      serviceCalled = true;
      throw new Error('should not write receipt');
    },
  };

  for (const badDossier of [
    'not-an-object',
    '',
    42,
    0,
    true,
    false,
    null,
    [],
    revokedDossier,
  ]) {
    await assert.rejects(
      () =>
        verifyEvidence({
          service,
          graphs: new Map(),
          caller: { agentId: 'mcp' },
          mountId: 'support',
          proposition: 'What evidence supports cancellation?',
          plan: supportPlan(),
          dossier: badDossier,
        }),
      (error) =>
        error?.name === 'KnoloPluginError' && error?.code === 'QUERY_INVALID'
    );
  }
  assert.equal(serviceCalled, false);
});
