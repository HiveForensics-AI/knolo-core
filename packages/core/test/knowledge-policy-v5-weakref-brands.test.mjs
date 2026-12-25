import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('evaluateKnowledgeQueryPolicyV5 rejects prototype-stripped WeakRef and FinalizationRegistry policies', () => {
  const realPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ action: 'query', effect: 'allow', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy: realPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('secret policy'),
        meta: {},
      },
    ],
  });
  const qr = queryKnowledgeImageV5(image, 'FROM * SEARCH "secret" LIMIT 5');

  const exotics = [
    reparent(new WeakRef({}), Object.prototype, realPolicy),
    reparent(new WeakRef({}), null, realPolicy),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, realPolicy),
    reparent(new FinalizationRegistry(() => {}), null, realPolicy),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      realPolicy
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      realPolicy
    ),
  ];
  for (const badPolicy of exotics) {
    assert.throws(
      () =>
        evaluateKnowledgeQueryPolicyV5(image, qr, badPolicy, 'alice', 'query'),
      /policy/i
    );
  }
});
