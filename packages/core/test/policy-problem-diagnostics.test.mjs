import assert from 'node:assert/strict';
import test from 'node:test';
import { withPolicyReason } from '../dist/policy_problem.js';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

const throwMalformed = () => {
  throw new Error('Malformed V5 knowledge policy.');
};

test('withPolicyReason diagnoses inherited-prototype policies and exotic built-ins as non-plain objects', () => {
  const inherited = Object.create({ version: 1, default: 'deny' });
  assert.throws(() => withPolicyReason(inherited, throwMalformed), {
    message: 'Malformed V5 knowledge policy. The policy must be an object.',
  });

  const protoStrippedError = new Error('err');
  Object.setPrototypeOf(protoStrippedError, null);
  const protoSpoofedError = new Error('err2');
  Object.setPrototypeOf(protoSpoofedError, Object.prototype);
  const revoked = Proxy.revocable({ version: 1, default: 'deny' }, {});
  revoked.revoke();

  const exoticInputs = [
    new Date(),
    new Map(),
    new Set(),
    new RegExp('a'),
    new Uint8Array(1),
    new Error('raw'),
    protoStrippedError,
    protoSpoofedError,
    revoked.proxy,
  ];
  for (const bad of exoticInputs) {
    assert.throws(() => withPolicyReason(bad, throwMalformed), {
      message: 'Malformed V5 knowledge policy. The policy must be an object.',
    });
  }
});

test('withPolicyReason checks own properties on rules, rejects exotic/inherited rules, and detects sparse holes', () => {
  const inheritedRule = Object.create({ effect: 'allow', action: 'query' });
  assert.throws(
    () =>
      withPolicyReason(
        { version: 1, default: 'deny', rules: [inheritedRule] },
        throwMalformed
      ),
    {
      message:
        'Malformed V5 knowledge policy. rules[0] must be an object with effect and action.',
    }
  );

  assert.throws(
    () =>
      withPolicyReason(
        { version: 1, default: 'deny', rules: [new Date()] },
        throwMalformed
      ),
    {
      message:
        'Malformed V5 knowledge policy. rules[0] must be an object with effect and action.',
    }
  );

  const sparse = [];
  sparse[1] = { effect: 'allow', action: 'query' };
  assert.throws(
    () =>
      withPolicyReason(
        { version: 1, default: 'deny', rules: sparse },
        throwMalformed
      ),
    {
      message:
        'Malformed V5 knowledge policy. rules[0] must be an object with effect and action.',
    }
  );

  const revokedRules = Proxy.revocable([], {});
  revokedRules.revoke();
  assert.throws(
    () =>
      withPolicyReason(
        { version: 1, default: 'deny', rules: revokedRules.proxy },
        throwMalformed
      ),
    {
      message: 'Malformed V5 knowledge policy. rules must be an array.',
    }
  );

  const negZeroRules = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      withPolicyReason(
        { version: 1, default: 'deny', rules: negZeroRules },
        throwMalformed
      ),
    {
      message: 'Malformed V5 knowledge policy. rules must be an array.',
    }
  );
});

test('withPolicyReason caps huge Proxy rules scans without hanging and keeps null-proto & throwing-getter behavior', () => {
  const validRule = { effect: 'allow', action: 'query' };
  let indexedReads = 0;
  const hugeRulesProxy = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      indexedReads += 1;
      return validRule;
    },
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        return {
          value: Number.MAX_SAFE_INTEGER,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      return {
        value: validRule,
        writable: true,
        enumerable: true,
        configurable: true,
      };
    },
  });
  const t0 = performance.now();
  assert.throws(
    () =>
      withPolicyReason(
        { version: 1, default: 'deny', rules: hugeRulesProxy },
        throwMalformed
      ),
    {
      message: 'Malformed V5 knowledge policy.',
    }
  );
  const elapsed = performance.now() - t0;
  assert.equal(indexedReads, 1024);
  assert.ok(elapsed < 2000, `Expected <2000ms, got ${elapsed}ms`);

  const nullProtoRule = Object.assign(Object.create(null), {
    effect: 'allow',
    action: 'write',
  });
  const nullProtoPolicy = Object.assign(Object.create(null), {
    version: 1,
    default: 'deny',
    rules: [nullProtoRule],
  });
  assert.throws(() => withPolicyReason(nullProtoPolicy, throwMalformed), {
    message:
      'Malformed V5 knowledge policy. rules[0].action must be "query" or "read", with one rule for each.',
  });

  const thrown = new Error('Invalid V5 policy from getter');
  const throwingPolicy = {
    version: 1,
    get default() {
      throw thrown;
    },
  };
  assert.throws(
    () =>
      withPolicyReason(throwingPolicy, () => {
        throw thrown;
      }),
    (err) => err === thrown
  );
});

test('evaluateKnowledgeQueryPolicyV5 surfaces plain-object and sparse-rule diagnostics end to end', () => {
  const goodPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy: goodPolicy,
    objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');

  assert.throws(
    () =>
      evaluateKnowledgeQueryPolicyV5(
        image,
        query,
        Object.create({ version: 1, default: 'deny' }),
        'alice'
      ),
    {
      message: 'Malformed V5 knowledge policy. The policy must be an object.',
    }
  );

  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, query, new Date(), 'alice'),
    {
      message: 'Malformed V5 knowledge policy. The policy must be an object.',
    }
  );
});
