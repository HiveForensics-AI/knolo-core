import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  jaccard5,
  jaccardFromSets,
  ngramSet,
} from '../dist/quality/similarity.js';
import { normalize } from '../dist/tokenize.js';

test('ngramSet slices Unicode code points without splitting astral surrogate pairs', () => {
  // '𠮷' (U+20BB7) is a CJK Extension B letter preserved by normalize(); UTF-16 slicing split it into lone surrogates.
  const grams = [...ngramSet('𠮷野家', 2)];
  assert.deepEqual(grams, ['𠮷野', '野家']);
  for (const gram of grams) {
    assert.equal(gram.isWellFormed(), true);
  }

  // Length check uses code points, not UTF-16 code units ('𠮷野' is 2 code points, 3 UTF-16 code units).
  assert.deepEqual([...ngramSet('𠮷野', 3)], ['𠮷野']);
});

test('jaccardFromSets rejects non-string Set elements and uses Set.prototype.forEach directly', () => {
  for (const bad of [1, null, undefined, {}, Symbol('x')]) {
    assert.throws(
      () => jaccardFromSets(new Set(['a', bad]), new Set(['a'])),
      TypeError
    );
    assert.throws(
      () => jaccardFromSets(new Set(['a']), new Set([bad])),
      TypeError
    );
  }

  // Shadowed forEach on genuine Set instances is bypassed via captured intrinsic Set.prototype.forEach.
  const sA = new Set(['alpha', 'beta']);
  const sB = new Set(['beta', 'gamma']);
  Object.defineProperty(sA, 'forEach', {
    value() {
      throw new Error('shadowed forEach must not run');
    },
  });
  assert.equal(jaccardFromSets(sA, sB), 1 / 3);
});

test('ngramSet gives the same n-grams for text with and without surrogate pairs', () => {
  const perCharacter = (text, n) => {
    const chars = [...normalize(text)];
    return chars
      .slice(0, Math.max(0, chars.length - n + 1))
      .map((_, i) => chars.slice(i, i + n).join(''));
  };
  for (const text of [
    'the pump seal wears out',
    '환불 정책을 확인하세요',
    'naive 𠮷野家 menu',
  ]) {
    assert.deepEqual([...ngramSet(text)], [...new Set(perCharacter(text, 5))]);
  }
});

test('jaccard5 does not copy the n-gram sets it has just built', () => {
  // query() compares passages thousands of times, so this decides its speed.
  const [a, b] = ['the pump seal wears out', 'the pump seal is worn'];
  const expected = jaccardFromSets(ngramSet(a), ngramSet(b));
  assert.equal(jaccard5(a, b), expected);

  const url = new URL('../dist/quality/similarity.js', import.meta.url).href;
  // The wrap needs a child process: this one keeps its built-ins.
  const script = `
    const { jaccard5, ngramSet } = await import(${JSON.stringify(url)});
    const [a, b] = ${JSON.stringify([a, b])};
    const { add } = Set.prototype;
    let calls = 0;
    Set.prototype.add = function (value) {
      calls += 1;
      return Reflect.apply(add, this, [value]);
    };
    ngramSet(a);
    ngramSet(b);
    const built = calls;
    jaccard5(a, b);
    console.log(JSON.stringify({ built, compared: calls - built }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { built, compared } = JSON.parse(child.stdout);
  assert.equal(compared, built);
});
