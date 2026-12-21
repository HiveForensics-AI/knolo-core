import assert from 'node:assert/strict';

export function parse(text) {
  const rows = JSON.parse(text.match(/```json\s*([\s\S]*?)```/)[1]);
  assert.equal(rows.length, 7);
  for (const row of rows) {
    assert.equal(row.length, 3);
    for (const v of row) {
      assert.equal(v.length, 4);
      assert.ok(v.every((x) => [-1, 0, 1].includes(x)));
    }
  }
  return rows;
}

// Split a 4x4 coordinate into a block index and a within-block index.
function tensor(a, b) {
  return Array.from(
    { length: 16 },
    (_, i) => a[2 * (i >> 3) + ((i >> 1) & 1)] * b[2 * ((i >> 2) & 1) + (i & 1)]
  );
}

export function square(rows) {
  return rows.flatMap((a) => rows.map((b) => a.map((v, i) => tensor(v, b[i]))));
}

export function check(rows, n) {
  const errors = [];
  const size = n * n;
  for (let a = 0; a < size; a++) {
    for (let b = 0; b < size; b++) {
      for (let c = 0; c < size; c++) {
        const expected = Number(
          a % n === Math.floor(b / n) && c === a - (a % n) + (b % n)
        );
        const actual = rows.reduce((s, [u, v, w]) => s + u[a] * v[b] * w[c], 0);
        if (actual !== expected) errors.push({ a, b, c, expected, actual });
      }
    }
  }
  return errors;
}
