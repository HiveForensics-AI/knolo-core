import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindingKey,
  compareStrings,
  relationKey,
  selectedEvidenceKey,
} from '../scripts/bench-producers.mjs';

test('W6-BUG-08: bindingKey prevents comma and space delimiter collisions and sorts deterministically', () => {
  // Comma inside requirement must not collide with two separate requirements.
  const singleCommaReq = bindingKey({
    concept: 'termination',
    source: 'support.md',
    requirements: ['a,b'],
  });
  const twoReqs = bindingKey({
    concept: 'termination',
    source: 'support.md',
    requirements: ['a', 'b'],
  });
  assert.notEqual(singleCommaReq, twoReqs);

  // Order independence with deterministic comparator.
  const reordered = bindingKey({
    concept: 'termination',
    source: 'support.md',
    requirements: ['b', 'a'],
  });
  assert.equal(twoReqs, reordered);

  // Space inside concept vs space inside source must not collide.
  const spaceInConcept = bindingKey({
    concept: 'a b',
    source: 'c',
    requirements: ['r'],
  });
  const spaceInSource = bindingKey({
    concept: 'a',
    source: 'b c',
    requirements: ['r'],
  });
  assert.notEqual(spaceInConcept, spaceInSource);

  // Distinguishes missing authority vs empty string vs number vs numeric string.
  const authMissing = bindingKey({
    concept: 'c',
    source: 's',
    requirements: [],
  });
  const authEmpty = bindingKey({
    concept: 'c',
    source: 's',
    requirements: [],
    authority: '',
  });
  const authNum = bindingKey({
    concept: 'c',
    source: 's',
    requirements: [],
    authority: 80,
  });
  const authStr = bindingKey({
    concept: 'c',
    source: 's',
    requirements: [],
    authority: '80',
  });
  assert.equal(new Set([authMissing, authEmpty, authNum, authStr]).size, 4);

  // Rejects -0 authority and revoked Proxies / sparse requirements cleanly.
  assert.throws(
    () =>
      bindingKey({
        concept: 'c',
        source: 's',
        requirements: [],
        authority: -0,
      }),
    /authority/
  );
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => bindingKey(revoked), TypeError);
  assert.throws(
    () => bindingKey({ concept: 'c', source: 's', requirements: revoked }),
    TypeError
  );
  const sparse = [];
  sparse[2] = 'r';
  assert.throws(
    () => bindingKey({ concept: 'c', source: 's', requirements: sparse }),
    TypeError
  );
});

test('W6-BUG-08: relationKey prevents space delimiter collisions for tuple and object relations', () => {
  assert.equal(
    relationKey(['agreement', 'permits', 'termination']),
    relationKey({ from: 'agreement', type: 'permits', to: 'termination' })
  );
  assert.notEqual(
    relationKey(['a b', 'c', 'd']),
    relationKey(['a', 'b c', 'd'])
  );
  assert.notEqual(
    relationKey({ from: 'a b', type: 'c', to: 'd' }),
    relationKey({ from: 'a', type: 'b c', to: 'd' })
  );
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => relationKey(revoked), TypeError);
});

test('W6-BUG-08: selectedEvidenceKey prevents comma collisions and uses deterministic code-point sorting', () => {
  const singleCommaId = selectedEvidenceKey([{ id: 'e1,e2' }]);
  const twoIds = selectedEvidenceKey([{ id: 'e1' }, { id: 'e2' }]);
  const reversedTwoIds = selectedEvidenceKey([{ id: 'e2' }, { id: 'e1' }]);
  assert.notEqual(singleCommaId, twoIds);
  assert.equal(twoIds, reversedTwoIds);

  assert.deepEqual(['b', 'A', 'a', 'B'].sort(compareStrings), [
    'A',
    'B',
    'a',
    'b',
  ]);
  assert.equal(compareStrings('x', 'x'), 0);

  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => selectedEvidenceKey(revoked), TypeError);
});
