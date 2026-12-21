// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';

// One regression, inherited by every descendant. A run fails precisely when
// its revision's ancestry (including itself) contains the culprit.
export function plan({ history, costs, runs }, local = []) {
  assert.ok(
    history.length > 0 && history.length <= 16,
    'expected 1 to 16 revisions'
  );
  const ancestors = new Map();
  const tips = new Set();
  for (const [id, ...parents] of history) {
    assert.ok(
      typeof id === 'string' && /^[a-z0-9-]+$/.test(id) && !ancestors.has(id),
      'invalid or duplicate revision'
    );
    assert.equal(
      parents.length === 0,
      ancestors.size === 0,
      'expected a single root'
    );
    assert.equal(new Set(parents).size, parents.length, 'duplicate parent');
    const seen = new Set([id]);
    for (const parent of parents) {
      assert.ok(ancestors.has(parent), 'expected parents before children');
      for (const ancestor of ancestors.get(parent)) seen.add(ancestor);
      tips.delete(parent);
    }
    ancestors.set(id, seen);
    tips.add(id);
  }
  assert.equal(tips.size, 1, 'expected a single tip');
  const minutes = new Map();
  for (const row of costs) {
    assert.equal(row.length, 2, 'expected a revision and a cost');
    const [id, cost] = row;
    assert.ok(
      ancestors.has(id) && !minutes.has(id),
      'unknown or duplicate cost'
    );
    assert.ok(
      cost === null ||
        (Number.isSafeInteger(cost) &&
          cost > 0 &&
          cost <= Number.MAX_SAFE_INTEGER / history.length),
      'invalid cost'
    );
    minutes.set(id, cost);
  }
  assert.equal(minutes.size, history.length, 'missing cost');

  const ids = [...ancestors.keys()];
  let candidates = ids;
  for (const row of [...runs, ...local]) {
    assert.equal(row.length, 2, 'expected a revision and a result');
    const [id, result] = row;
    assert.ok(minutes.get(id), 'unknown or untestable revision');
    assert.ok(result === 'pass' || result === 'fail', 'expected pass or fail');
    candidates = candidates.filter(
      (c) => ancestors.get(id).has(c) === (result === 'fail')
    );
  }
  assert.ok(
    candidates.length,
    'observations contradict the single-regression model'
  );

  // Every useful split shrinks both subsets. A terminal subset may contain
  // several revisions with identical outcomes on every runnable build.
  const memo = new Map();
  function solve(pool) {
    const key = pool.join(',');
    if (memo.has(key)) return memo.get(key);
    const choices = [];
    for (const id of ids) {
      if (minutes.get(id) === null) continue;
      const fail = pool.filter((c) => ancestors.get(id).has(c));
      if (fail.length === 0 || fail.length === pool.length) continue;
      const pass = pool.filter((c) => !ancestors.get(id).has(c));
      const worst =
        minutes.get(id) + Math.max(solve(pass).worst, solve(fail).worst);
      choices.push({ id, minutes: minutes.get(id), worst });
    }
    choices.sort((a, b) => a.worst - b.worst); // Ties keep history order.
    const answer = choices.length
      ? {
          status: 'test',
          next: choices[0].id,
          worst: choices[0].worst,
          choices,
        }
      : {
          status: pool.length === 1 ? 'identified' : 'indistinguishable',
          worst: 0,
        };
    memo.set(key, answer);
    return answer;
  }
  return { candidates, ...solve(candidates) };
}
