import assert from 'node:assert/strict';
import test from 'node:test';
import {
  selectAgentIdFromRouteDecisionV1,
  validateRouteDecisionV1,
} from '../dist/index.js';

const agent = (id) => ({
  id,
  version: 1,
  systemPrompt: [id],
  retrievalDefaults: { namespace: ['support'] },
});

const registry = { 'support.agent': agent('support.agent') };
const PROTOTYPE_KEYS = [
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  '__proto__',
];

const decision = (selected, candidates) => ({
  type: 'route_decision',
  selected,
  candidates,
});

test('validateRouteDecisionV1 rejects Object.prototype keys as agent ids', () => {
  for (const key of PROTOTYPE_KEYS) {
    assert.deepEqual(
      validateRouteDecisionV1(
        decision(key, [{ agentId: 'support.agent', score: 0.9 }]),
        registry
      ),
      { ok: false, error: `selected agent is not registered: ${key}` },
      `selected ${key}`
    );
    assert.deepEqual(
      validateRouteDecisionV1(
        decision('support.agent', [
          { agentId: 'support.agent', score: 0.9 },
          { agentId: key, score: 0.5 },
        ]),
        registry
      ),
      { ok: false, error: `candidate agent is not registered: ${key}` },
      `candidate ${key}`
    );
  }
});

test('selectAgentIdFromRouteDecisionV1 never selects an Object.prototype key', () => {
  for (const key of PROTOTYPE_KEYS) {
    assert.deepEqual(
      selectAgentIdFromRouteDecisionV1(
        decision(key, [{ agentId: key, score: 0.99 }]),
        registry
      ),
      { agentId: 'support.agent', reason: 'fallback' },
      `selected ${key}`
    );
    assert.deepEqual(
      selectAgentIdFromRouteDecisionV1(
        decision('missing.agent', [
          { agentId: key, score: 0.99 },
          { agentId: 'support.agent', score: 0.4 },
        ]),
        registry
      ),
      { agentId: 'support.agent', reason: 'top_candidate' },
      `candidate ${key}`
    );
    assert.deepEqual(
      selectAgentIdFromRouteDecisionV1(
        decision('missing.agent', [{ agentId: 'other.agent', score: 0.3 }]),
        registry,
        { fallbackAgentId: key }
      ),
      { agentId: 'support.agent', reason: 'fallback' },
      `fallback ${key}`
    );
  }
});

test('an empty registry still yields no agent for a prototype key', () => {
  assert.deepEqual(
    selectAgentIdFromRouteDecisionV1(
      decision('constructor', [{ agentId: 'toString', score: 1 }]),
      {},
      { fallbackAgentId: 'valueOf' }
    ),
    { agentId: '', reason: 'fallback' }
  );
});

test('registered agents keep routing, including one whose id is a prototype key', () => {
  const withConstructor = {
    ...registry,
    constructor: agent('constructor'),
  };
  const valid = decision('constructor', [
    { agentId: 'constructor', score: 0.8 },
    { agentId: 'support.agent', score: 0.6 },
  ]);
  assert.deepEqual(validateRouteDecisionV1(valid, withConstructor), {
    ok: true,
  });
  assert.deepEqual(selectAgentIdFromRouteDecisionV1(valid, withConstructor), {
    agentId: 'constructor',
    reason: 'selected',
  });
  // An own `__proto__` entry (for example from JSON.parse) is still an entry.
  const parsed = JSON.parse(
    '{"__proto__":{"id":"__proto__","version":1,"systemPrompt":["p"],"retrievalDefaults":{"namespace":["x"]}}}'
  );
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('__proto__', [{ agentId: '__proto__', score: 0.5 }]),
      parsed
    ),
    { ok: true }
  );
});

test('a valid explicit fallback takes precedence over the default one', () => {
  const two = { ...registry, 'z.agent': agent('z.agent') };
  assert.deepEqual(
    selectAgentIdFromRouteDecisionV1(
      decision('missing.agent', [{ agentId: 'other.agent', score: 0.3 }]),
      two,
      { fallbackAgentId: 'z.agent' }
    ),
    { agentId: 'z.agent', reason: 'fallback' }
  );
});

test('inherited custom entries are not registered agents', () => {
  const inherited = Object.create({
    'inherited.agent': agent('inherited.agent'),
  });
  inherited['support.agent'] = agent('support.agent');
  const route = decision('inherited.agent', [
    { agentId: 'inherited.agent', score: 1 },
  ]);
  assert.equal(validateRouteDecisionV1(route, inherited).ok, false);
  assert.deepEqual(selectAgentIdFromRouteDecisionV1(route, inherited), {
    agentId: 'support.agent',
    reason: 'fallback',
  });
});

test('the default fallback skips falsy registry entries', () => {
  const route = decision('missing.agent', [{ agentId: 'a.invalid', score: 1 }]);
  assert.deepEqual(
    selectAgentIdFromRouteDecisionV1(route, {
      'a.invalid': null,
      'z.valid': agent('z.valid'),
    }),
    { agentId: 'z.valid', reason: 'fallback' }
  );
  assert.deepEqual(
    selectAgentIdFromRouteDecisionV1(route, { 'a.invalid': null }),
    { agentId: '', reason: 'fallback' }
  );
});

test('a null-prototype registry routes the same way', () => {
  const bare = Object.assign(Object.create(null), registry);
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('support.agent', [{ agentId: 'support.agent', score: 0.9 }]),
      bare
    ),
    { ok: true }
  );
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('constructor', [{ agentId: 'support.agent', score: 0.9 }]),
      bare
    ).ok,
    false
  );
});

test('equal-score candidates are ordered bytewise, not by locale collation', () => {
  const ids = ['a', 'A'];
  const bytewise = [...ids].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0
  );
  // Sanity: the two orders differ for this set on any host locale.
  assert.notDeepEqual([...ids].sort((l, r) => l.localeCompare(r)), bytewise);
  const result = selectAgentIdFromRouteDecisionV1(
    decision('missing', ids.map((agentId) => ({ agentId, score: 1 }))),
    { A: agent('A'), a: agent('a') }
  );
  assert.deepEqual(result, { agentId: bytewise[0], reason: 'top_candidate' });
});
