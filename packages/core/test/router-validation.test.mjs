import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  isRouteDecisionV1,
  selectAgentIdFromRouteDecisionV1,
  validateRouteDecisionV1,
} from '../dist/index.js';

function validDecision(overrides = {}) {
  return {
    type: 'route_decision',
    selected: 'agent-a',
    candidates: [{ agentId: 'agent-a', score: 0.9 }],
    ...overrides,
  };
}

test('isRouteDecisionV1 rejects arrays, sparse lists, invalid optional fields, inherited properties, and -0 score', () => {
  assert.equal(isRouteDecisionV1(validDecision()), true);
  assert.equal(
    isRouteDecisionV1(
      validDecision({
        intent: 'billing',
        entities: { id: 1 },
        risk: 'low',
        needsTools: ['search'],
      })
    ),
    true
  );

  // Arrays as top-level or candidate objects
  const arrDecision = Object.assign([], validDecision());
  assert.equal(isRouteDecisionV1(arrDecision), false);

  const arrCandidate = Object.assign([], { agentId: 'agent-a', score: 0.5 });
  assert.equal(
    isRouteDecisionV1(validDecision({ candidates: [arrCandidate] })),
    false
  );

  // Sparse needsTools and sparse candidates
  const sparseTools = [];
  sparseTools.length = 1;
  assert.equal(
    isRouteDecisionV1(validDecision({ needsTools: sparseTools })),
    false
  );
  const sparseCandidates = [];
  sparseCandidates.length = 1;
  assert.equal(
    isRouteDecisionV1(validDecision({ candidates: sparseCandidates })),
    false
  );

  // Invalid optional fields
  assert.equal(isRouteDecisionV1(validDecision({ intent: 42 })), false);
  assert.equal(isRouteDecisionV1(validDecision({ entities: [] })), false);
  assert.equal(isRouteDecisionV1(validDecision({ risk: 'critical' })), false);

  // -0 score
  assert.equal(
    isRouteDecisionV1(
      validDecision({ candidates: [{ agentId: 'agent-a', score: -0 }] })
    ),
    false
  );

  // Inherited decision fields
  assert.equal(isRouteDecisionV1(Object.create(validDecision())), false);
});

test('selectAgentIdFromRouteDecisionV1 breaks equal-score ties deterministically by code unit and handles non-object registry', () => {
  const decision = {
    type: 'route_decision',
    selected: 'missing',
    candidates: [
      { agentId: 'b-agent', score: 0.8 },
      { agentId: 'Z-agent', score: 0.8 },
    ],
  };
  const registry = {
    'b-agent': { id: 'b-agent' },
    'Z-agent': { id: 'Z-agent' },
  };
  // In deterministic UTF-16 code-unit order, 'Z' (90) < 'b' (98).
  const picked = selectAgentIdFromRouteDecisionV1(decision, registry);
  assert.deepEqual(picked, { agentId: 'Z-agent', reason: 'top_candidate' });

  // Non-object registry fails closed instead of throwing TypeError.
  assert.deepEqual(validateRouteDecisionV1(validDecision(), null), {
    ok: false,
    error: 'selected agent is not registered: agent-a',
  });
});

// Firefox has one `stack` getter on Error.prototype. It returns '' for an object
// that is not an Error. The modules look the getter up while they load, so this
// needs its own process, with an Error class that behaves the same way.
test('plain objects are accepted where Error.prototype has a stack getter', () => {
  const script = `
    const NativeError = Error;
    globalThis.Error = class Error extends NativeError {
      get stack() { return this instanceof NativeError ? 'at main' : ''; }
    };
    const core = await import(${JSON.stringify(new URL('../dist/index.js', import.meta.url).href)});
    const attempt = (run) => {
      try { return run(); } catch (error) { return error.message; }
    };
    const policy = { version: 1, default: 'allow', rules: [] };
    const image = core.createKnowledgeImageV5({
      policy,
      objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} }],
    });
    const found = core.queryKnowledgeImageV5(image, 'FROM * SEARCH "alpha"');
    const route = {
      type: 'route_decision',
      selected: 'a',
      candidates: [{ agentId: 'a', score: 1 }],
    };
    console.log(JSON.stringify({
      cortex: attempt(() => core.remember(core.createCortex({ actor: 'alice' }), { kind: 'fact', text: 'A' }).memory.text),
      policy: attempt(() => core.evaluateKnowledgeQueryPolicyV5(image, found, policy, 'alice').decision),
      studio: attempt(() => core.inspectKnowledgeStudioManagementV5({ image }).valid),
      route: core.isRouteDecisionV1(route),
      error: core.isRouteDecisionV1(Object.assign(new NativeError('x'), route)),
      errorOptions: attempt(() => core.createCortex(new Error('x'))),
    }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    cortex: 'A',
    policy: 'allow',
    studio: true,
    route: true,
    error: false,
    errorOptions: 'Cortex options must be a plain object.',
  });
});
