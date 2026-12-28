// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { chart, jobs } from './charts.mjs';

test('each axis uses the minimum integer pixels covering both bleed edges', () => {
  for (const job of jobs) {
    const [name, , width, height] = job;
    const rows = chart(job)
      .split('\n')
      .filter((line) => /^\| \d/u.test(line));
    assert.equal(rows.length, 3);
    for (const [i, margin] of [0, 2, 3].entries()) {
      const fields = rows[i]
        .split('|')
        .slice(1, -1)
        .map((part) => part.trim());
      const expected = [width + margin * 2, height + margin * 2];
      assert.equal(fields[0], String(margin));
      assert.equal(fields[1], expected.join(' × '));
      assert.equal(fields.length, 5);
      for (const [k, ppi] of [300, 350, 600].entries()) {
        const axes = fields[k + 2].split(' × ').map(Number);
        assert.equal(axes.length, 2);
        for (const [axis, pixels] of axes.entries()) {
          const required = expected[axis] * 10 * ppi;
          const context = [name, margin, ppi, axis].join(' / ');
          assert.ok(Number.isInteger(pixels), context);
          assert.ok(254 * pixels >= required, context);
          assert.ok(254 * (pixels - 1) < required, context);
        }
      }
    }
  }
});
