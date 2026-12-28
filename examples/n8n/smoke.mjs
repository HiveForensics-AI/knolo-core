// Offline smoke test for examples/n8n/kar-branch.json.
// Loads the shipped workflow file, checks its shape against the parameters the
// n8n-nodes-knolo node actually declares, then executes the workflow's own
// Knolo node parameters (with the placeholder paths replaced the way the README
// instructs) against a temporary pinned KAR image, and follows the workflow's
// IF condition to the Met and Not met branches for a satisfied and an
// unsatisfied plan.
// Usage: node examples/n8n/smoke.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const encoder = new TextEncoder();

// The example loads the node from this workspace package, so the smoke resolves
// the built node and its n8n-workflow peer the same way the package's own test
// suite does.
const nodeRequire = createRequire(
  path.join(repoRoot, 'packages/n8n-nodes-knolo', 'package.json')
);
const { Knolo } = nodeRequire('./dist/nodes/Knolo/Knolo.node.js');

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy(principal = 'n8n:reader') {
  return {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'chunk' },
    ],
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

function supportPlan(floorsFs) {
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
    floors: { F_S: floorsFs, F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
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

function nodeByName(workflow, name) {
  const found = workflow.nodes.find((node) => node.name === name);
  assert.ok(found, `workflow must define the ${name} node`);
  return found;
}

function execute(parameters, items) {
  const node = new Knolo();
  const context = {
    getInputData() {
      return items;
    },
    getNode() {
      return {
        id: 'knolo',
        name: 'Knolo',
        type: 'n8n-nodes-knolo.knolo',
        typeVersion: 1,
        position: [0, 0],
        parameters,
      };
    },
    getNodeParameter(name) {
      if (!Object.hasOwn(parameters, name)) {
        throw new Error(`unexpected parameter ${name}`);
      }
      return parameters[name];
    },
    continueOnFail() {
      return false;
    },
  };
  return node.execute.call(context);
}

// Replaces the placeholders the README tells a user to replace before running
// the workflow, and keeps every other Knolo-node value exactly as the example
// ships it (operation, agentId, mountId, principal, proposition).
function materialize(exampleParameters, fixture) {
  const substituted = { ...exampleParameters };
  substituted.imagePath = fixture.imagePath;
  substituted.policyPath = fixture.policyPath;
  substituted.auditDir = fixture.auditDir;
  substituted.karGraphPath = fixture.graphPath;
  substituted.sha256 = fixture.sha256;
  substituted.stateRoot = fixture.stateRoot;
  substituted.karGraphSha256 = fixture.graphSha256;
  substituted.plan = JSON.stringify(fixture.plan);
  // Fields the node reads for other operations; empty keeps karEvaluate away
  // from the item-fallback path.
  for (const name of [
    'grokHome',
    'builtAt',
    'sourceDigest',
    'sourceRoots',
    'query',
    'imageId',
    'result',
    'dossier',
    'trace',
    'question',
  ]) {
    substituted[name] = '';
  }
  substituted.limit = 0;
  substituted.objectId = '';
  return substituted;
}

async function buildFixture(plan) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-example-'));
  const policy = allowPolicy();
  const image = createKnowledgeImageV5({
    actor: 'kar-v1-support',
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
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const parsed = parseCegSource(supportSource);
  if (!parsed.ok) {
    throw new Error(JSON.stringify(parsed.diagnostics));
  }
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  if (!compiled.ok) {
    throw new Error(JSON.stringify(compiled.diagnostics));
  }
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  const graphPath = path.join(root, 'support.kar.json');
  await writeFile(graphPath, graphBytes);
  return {
    root,
    imagePath,
    policyPath,
    auditDir: path.join(root, 'audit'),
    graphPath,
    sha256: hash(image.bytes),
    stateRoot: image.stateRoot,
    graphSha256: hash(graphBytes),
    plan,
  };
}

// Evaluates the workflow's IF condition the way the example uses it: a single
// `={{ $json.<field> }}` left value compared with the boolean "true" operator.
function ifBranch(workflow, item) {
  const ifNode = nodeByName(workflow, 'Requirements met');
  const conditions = ifNode.parameters?.conditions?.conditions ?? [];
  assert.equal(conditions.length, 1, 'the example must keep one IF condition');
  const condition = conditions[0];
  const match = /^=?\{\{\s*\$json\.([A-Za-z0-9_]+)\s*\}\}$/u.exec(
    String(condition.leftValue)
  );
  assert.ok(
    match,
    `the IF left value must stay {{ $json.<field> }}, got ${condition.leftValue}`
  );
  assert.equal(
    condition.operator?.type,
    'boolean',
    'the IF operator must stay boolean'
  );
  assert.equal(
    condition.operator?.operation,
    'true',
    'the IF operator must stay "true"'
  );
  const value = item[match[1]];
  const taken = value === true;
  const outputs = workflow.connections[ifNode.name]?.main ?? [];
  const branch = outputs[taken ? 0 : 1];
  assert.ok(
    Array.isArray(branch) && branch.length === 1,
    'both IF outputs must stay connected'
  );
  return branch[0].node;
}

test('the kar-branch example matches the node and branches on ok', async () => {
  const workflow = JSON.parse(
    await readFile(path.join(here, 'kar-branch.json'), 'utf8')
  );

  // Shape: trigger -> Knolo -> Requirements met -> Met / Not met.
  const trigger = nodeByName(workflow, 'When clicking Execute');
  assert.equal(trigger.type, 'n8n-nodes-base.manualTrigger');
  const knoloNode = nodeByName(workflow, 'Knolo');
  assert.equal(knoloNode.type, 'n8n-nodes-knolo.knolo');
  assert.equal(knoloNode.typeVersion, 1);
  assert.equal(knoloNode.parameters.operation, 'karEvaluate');
  const met = nodeByName(workflow, 'Met');
  const notMet = nodeByName(workflow, 'Not met');
  assert.equal(met.type, 'n8n-nodes-base.noOp');
  assert.equal(notMet.type, 'n8n-nodes-base.noOp');
  assert.equal(
    workflow.connections['When clicking Execute'].main[0][0].node,
    'Knolo'
  );
  assert.equal(workflow.connections.Knolo.main[0][0].node, 'Requirements met');

  // Drift check: every parameter the example sets must still exist on the
  // node, so the example fails loudly when the node's parameter set changes.
  const declared = new Set(
    new Knolo().description.properties.map((property) => property.name)
  );
  for (const name of Object.keys(knoloNode.parameters)) {
    assert.ok(
      declared.has(name),
      `kar-branch.json sets ${name}, which the node no longer declares`
    );
  }
  for (const name of [
    'agentId',
    'mountId',
    'imagePath',
    'sha256',
    'stateRoot',
    'policyPath',
    'auditDir',
    'principal',
    'karGraphPath',
    'karGraphSha256',
  ]) {
    assert.ok(
      declared.has(name),
      `the node must keep declaring ${name} for the example`
    );
  }

  // Satisfied plan: floor 1 of the single cancel-allowed requirement.
  const satisfied = await buildFixture(supportPlan('1'));
  const satisfiedParameters = materialize(knoloNode.parameters, satisfied);
  const [satisfiedOutput] = await execute(satisfiedParameters, [{ json: {} }]);
  const satisfiedBody = satisfiedOutput[0].json;
  assert.equal(satisfiedBody.ok, true, JSON.stringify(satisfiedBody));
  assert.equal(satisfiedBody.status, 'SATISFIED');
  assert.match(satisfiedBody.receiptId, /^er_[a-f0-9]{24}$/u);
  assert.equal(satisfiedBody.receipt.receiptId, satisfiedBody.receiptId);
  assert.equal(satisfiedBody.receipt.tool, 'knolo_kar_evaluate');
  assert.equal(
    satisfiedBody.receipt.caller.agentId,
    knoloNode.parameters.agentId
  );
  const receipt = JSON.parse(
    await readFile(
      path.join(satisfied.auditDir, `${satisfiedBody.receiptId}.json`),
      'utf8'
    )
  );
  assert.equal(receipt.tool, 'knolo_kar_evaluate');
  assert.equal(
    ifBranch(workflow, satisfiedBody),
    'Met',
    'a SATISFIED evaluation must take the Met branch'
  );

  // Unsatisfied plan: same image and graph, but the floor asks for two
  // bindings of the single requirement and only one exists.
  const unsatisfied = await buildFixture(supportPlan('2'));
  const unsatisfiedParameters = materialize(knoloNode.parameters, unsatisfied);
  const [unsatisfiedOutput] = await execute(unsatisfiedParameters, [
    { json: {} },
  ]);
  const unsatisfiedBody = unsatisfiedOutput[0].json;
  assert.equal(unsatisfiedBody.ok, false, JSON.stringify(unsatisfiedBody));
  assert.notEqual(unsatisfiedBody.status, 'SATISFIED');
  assert.equal(
    ifBranch(workflow, unsatisfiedBody),
    'Not met',
    'an unsatisfied evaluation must take the Not met branch'
  );
});
