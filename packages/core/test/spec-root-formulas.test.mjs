import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  createKnowledgeRunV1,
  evaluateKnowledgeQueryPolicyV5,
  inspectKnowledgeRuntimeV5,
  inspectKnowledgeStudioManagementV5,
  knowledgePolicyRootV5,
  knowledgeRunInputRootV1,
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

const specFolder = new URL('../../../spec/', import.meta.url);
const specs = readdirSync(specFolder)
  .filter((name) => /^KIP-\d+.*\.md$/.test(name))
  .map((name) => readFileSync(new URL(name, specFolder), 'utf8'))
  .join('\n');

/** The root of a value, with the domain bytes as the formula in the KIP writes them. */
function rootAsWritten(domain, value) {
  const formulas = [
    ...specs.matchAll(
      new RegExp(`(knolo:${domain}:v1)(\\\\0)?"? \\|\\| canonical_cbor`, 'g')
    ),
  ];
  assert.equal(formulas.length, 1, `one formula for ${domain}`);
  const [, name, nul] = formulas[0];
  const digest = createHash('sha256')
    .update(nul ? `${name}\0` : name)
    .update(canonicalCbor(value))
    .digest('hex');
  return `sha256-${digest}`;
}

const without = (value, key) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));

test('the root formulas in the KIPs give the roots that core computes', () => {
  const policy = {
    default: 'deny',
    rules: [{ action: 'query', effect: 'allow', principal: 'alice' }],
  };
  const object = {
    kind: 'chunk',
    bytes: new TextEncoder().encode('Refunds take ten days.'),
    meta: { source: 'refunds.md' },
  };
  const image = createKnowledgeImageV5({
    policy: { version: 1, ...policy },
    objects: [object],
  });
  const { stateRoot } = image;
  const [stored] = mountKnowledgeImageV5(image.bytes).objects;
  const result = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "refunds"');
  const decision = evaluateKnowledgeQueryPolicyV5(
    image,
    result,
    { version: 1, ...policy },
    'alice'
  );
  const index = createKnowledgeQueryIndexV5(image);
  const input = { question: 'How long does a refund take?' };
  const run = createKnowledgeRunV1({
    agentId: 'support',
    imageStateRoot: stateRoot,
    input,
    createdAt: 100,
  });
  const diagnostics = inspectKnowledgeRuntimeV5({ image });
  const studio = inspectKnowledgeStudioManagementV5({ image });

  const roots = {
    object: [stored.id, object],
    'query-plan': [result.planRoot, result.plan],
    'query-result': [
      result.resultRoot,
      {
        objectIds: [stored.id],
        planRoot: result.planRoot,
        stateRoot,
      },
    ],
    policy: [knowledgePolicyRootV5({ version: 1, ...policy }), policy],
    authorization: [
      decision.authorizationRoot,
      {
        action: 'query',
        allowedObjectIds: [stored.id],
        decision: 'allow',
        deniedObjectIds: [],
        planRoot: result.planRoot,
        policyRoot: decision.policyRoot,
        principal: 'alice',
        stateRoot,
      },
    ],
    'query-index': [index.indexRoot, without(index, 'indexRoot')],
    'run-id': [
      run.runId,
      {
        agentId: 'support',
        createdAt: 100,
        imageStateRoot: stateRoot,
        inputRoot: knowledgeRunInputRootV1(input),
        version: 1,
      },
    ],
    'runtime-diagnostics': [
      diagnostics.diagnosticsRoot,
      without(diagnostics, 'diagnosticsRoot'),
    ],
    'studio-management': [
      studio.managementRoot,
      without(studio, 'managementRoot'),
    ],
  };
  const wrong = Object.entries(roots)
    .filter(([domain, [root, value]]) => rootAsWritten(domain, value) !== root)
    .map(([domain]) => domain);
  assert.deepEqual(wrong, []);
});
