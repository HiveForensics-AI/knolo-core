import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  knowledgePolicyRootV5,
} from '../dist/index.js';

test('knowledgePolicyRootV5 rejects non-objects, inherited fields, sparse rules, and whitespace-only principal/kind', () => {
  assert.throws(() => knowledgePolicyRootV5(null), /Unsupported V5 policy/);
  assert.throws(
    () =>
      knowledgePolicyRootV5(Object.create({ version: 1, default: 'allow' })),
    /Unsupported V5 policy/
  );
  assert.throws(
    () => knowledgePolicyRootV5({ version: 1, default: 'deny', rules: 'bad' }),
    /Invalid V5 policy rule/
  );
  // eslint-disable-next-line no-sparse-arrays
  const sparse = [,];
  assert.throws(
    () => knowledgePolicyRootV5({ version: 1, default: 'deny', rules: sparse }),
    /Invalid V5 policy rule/
  );
  assert.throws(
    () =>
      knowledgePolicyRootV5({
        version: 1,
        default: 'deny',
        rules: [{ effect: 'allow', action: 'read', principal: '   ' }],
      }),
    /Invalid V5 policy principal/
  );
  assert.throws(
    () =>
      knowledgePolicyRootV5({
        version: 1,
        default: 'deny',
        rules: [{ effect: 'allow', action: 'read', kind: '   ' }],
      }),
    /Invalid V5 policy kind/
  );
});

test('createKnowledgeImageV5 sorts objects and events without calling host localeCompare', (t) => {
  const spy = t.mock.method(String.prototype, 'localeCompare');
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha'),
        meta: { n: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('beta'),
        meta: { n: 2 },
      },
    ],
  });
  assert.equal(image.objects.length, 2);
  assert.equal(image.events.length, 2);
  assert.equal(spy.mock.callCount(), 0);
});
