import assert from 'node:assert/strict';
import test from 'node:test';
import { fromGregorian, parseWareki, toGregorian, ERAS } from './wareki.mjs';

test('era boundaries round-trip', () => {
  for (const e of ERAS) {
    if (e.start >= '1873-01-01') {
      const w = fromGregorian(e.start);
      assert.equal(w.era, e.name);
      assert.equal(w.year, 1);
      assert.equal(toGregorian(w.label), e.start);
    }
    if (e.end) assert.equal(fromGregorian(e.end).era, e.name);
  }
});

test('shared years depend on the day', () => {
  assert.equal(fromGregorian('1989-01-07').label, '昭和64年1月7日');
  assert.equal(fromGregorian('1989-01-08').label, '平成元年1月8日');
  assert.equal(fromGregorian('2019-04-30').label, '平成31年4月30日');
  assert.equal(fromGregorian('2019-05-01').label, '令和元年5月1日');
  assert.equal(fromGregorian('1926-12-25').label, '昭和元年12月25日');
  assert.equal(fromGregorian('1912-07-29').label, '明治45年7月29日');
  assert.equal(fromGregorian('2019-05-01', { gannen: false }).label, '令和1年5月1日');
});

test('gannen and digit year are the same', () => {
  assert.equal(toGregorian('令和元年5月1日'), toGregorian('令和1年5月1日'));
});

test('three- and four-digit Reiwa years round-trip within four-digit ISO years', () => {
  for (const [iso, label, short] of [
    ['2118-01-01', '令和100年1月1日', 'R100.01.01'],
    ['9999-12-31', '令和7981年12月31日', 'R7981.12.31'],
  ]) {
    const wareki = fromGregorian(iso);
    assert.equal(wareki.label, label);
    assert.equal(toGregorian(wareki.label), iso);
    assert.equal(toGregorian(short), iso);
  }
  assert.throws(() => toGregorian('令和7982年1月1日'), { code: 'BAD_DATE' });
});

test('input normalization', () => {
  assert.equal(toGregorian('平成３１年４月３０日'), '2019-04-30');
  assert.equal(toGregorian('㋿2年2月29日'), '2020-02-29');
  assert.equal(toGregorian('㍼64年1月7日'), '1989-01-07');
  assert.equal(toGregorian('H31.04.30'), '2019-04-30');
  assert.equal(toGregorian('r1/5/1'), '2019-05-01');
  assert.equal(toGregorian('S 64-1-7'.replace(' ', '')), '1989-01-07');
});

test('dates outside the era are rejected with the right era', () => {
  for (const [input, suggestion] of [
    ['平成31年5月1日', '令和元年5月1日'],
    ['昭和64年1月8日', '平成元年1月8日'],
    ['大正15年12月25日', '昭和元年12月25日'],
    ['令和元年4月30日', '平成31年4月30日'],
  ]) {
    assert.throws(() => toGregorian(input), (e) => e.code === 'OUTSIDE_ERA' && e.suggestion === suggestion, input);
  }
});

test('pre-1873 and impossible dates are refused', () => {
  assert.throws(() => toGregorian('明治5年12月2日'), { code: 'PRE_GREGORIAN' });
  assert.throws(() => fromGregorian('1872-12-31'), { code: 'PRE_GREGORIAN' });
  assert.equal(toGregorian('明治6年1月1日'), '1873-01-01');
  assert.throws(() => toGregorian('令和3年2月29日'), { code: 'BAD_DATE' });
  assert.throws(() => toGregorian('平成0年1月1日'), { code: 'BAD_FORMAT' });
  assert.throws(() => parseWareki('2019年5月1日'), { code: 'BAD_FORMAT' });
});

test('every day 1873..2030 round-trips', () => {
  let t = Date.UTC(1873, 0, 1);
  const stop = Date.UTC(2031, 0, 1);
  let n = 0;
  for (; t < stop; t += 86400000, n++) {
    const iso = new Date(t).toISOString().slice(0, 10);
    assert.equal(toGregorian(fromGregorian(iso).label), iso);
    assert.equal(toGregorian(fromGregorian(iso, { gannen: false }).label), iso);
  }
  assert.ok(n > 57000);
});
