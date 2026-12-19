import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const certificate = JSON.parse(
  readFileSync(new URL('./circuit.json', import.meta.url))
);
function toggle(set, term) {
  if (set.has(term)) set.delete(term);
  else set.add(term);
}
function xor(a, b) {
  const out = new Set(a);
  for (const t of b) toggle(out, t);
  return out;
}
function product(a, b) {
  const out = new Set();
  for (const x of a) for (const y of b) toggle(out, x | y);
  return out;
}
// Independent oracle: unreduced convolution, then polynomial long division.
export function multiply(a, b, modulus = 0x1053) {
  let v = 0;
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++)
      if ((a >> i) & 1 && (b >> j) & 1) v ^= 1 << (i + j);
  for (let d = 22; d >= 12; d--) if ((v >> d) & 1) v ^= modulus << (d - 12);
  return v;
}
export function runBits(cert, a, b, z) {
  const bits = Array.from(
    { length: 36 },
    (_, i) => ((i < 12 ? a : i < 24 ? b : z) >> i % 12) & 1
  );
  for (const [op, ...w] of cert.gates)
    bits[w.at(-1)] ^= op === 'CX' ? bits[w[0]] : bits[w[0]] & bits[w[1]];
  return [0, 12, 24].map((start) =>
    bits.slice(start, start + 12).reduce((v, x, i) => v | (x << i), 0)
  );
}
export function certify(cert, requestedModulus = 0x1053) {
  assert.equal(cert.schema, 'finite-field-circuit-v1');
  assert.equal(cert.degree, 12);
  assert.equal(
    cert.modulus,
    requestedModulus,
    'wrong requested representation'
  );
  assert.equal(cert.modulus, 0x1053, 'unsupported certificate modulus');
  assert.deepEqual(cert.wireOrder, ['a[0:12]', 'b[0:12]', 'z[0:12]']);
  assert.equal(cert.bitOrder, 'coefficient of x^i at bit i');
  // Every reducible degree12 polynomial has a monic divisor degree<=6.
  function remainder(p, d) {
    const degree = (x) => 31 - Math.clz32(x);
    while (p && degree(p) >= degree(d)) p ^= d << (degree(p) - degree(d));
    return p;
  }
  for (let d = 1; d <= 6; d++)
    for (let f = 1 << d; f < 2 << d; f++)
      assert.notEqual(remainder(cert.modulus, f), 0, 'reducible modulus');
  const rows = Array.from({ length: 36 }, (_, i) => new Set([1n << BigInt(i)]));
  const counts = { CX: 0, CCX: 0 };
  for (const gate of cert.gates) {
    const [op, ...w] = gate;
    assert.ok(op === 'CX' || op === 'CCX', 'unknown phase/gate vocabulary');
    assert.equal(w.length, op === 'CX' ? 2 : 3);
    assert.ok(w.every((i) => Number.isInteger(i) && i >= 0 && i < 36));
    assert.equal(new Set(w).size, w.length);
    counts[op]++;
    rows[w.at(-1)] = xor(
      rows[w.at(-1)],
      op === 'CX' ? rows[w[0]] : product(rows[w[0]], rows[w[1]])
    );
  }
  const expected = Array.from(
    { length: 36 },
    (_, i) => new Set([1n << BigInt(i)])
  );
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      const v = multiply(1 << i, 1 << j, cert.modulus);
      for (let k = 0; k < 12; k++)
        if ((v >> k) & 1)
          toggle(expected[24 + k], (1n << BigInt(i)) | (1n << BigInt(12 + j)));
    }
  for (let i = 0; i < 36; i++)
    assert.deepEqual(rows[i], expected[i], 'ANF output wire ' + i);
  assert.deepEqual(counts, { CX: 1005, CCX: 42 });
  return {
    ok: true,
    method: 'exact square-free Boolean ANF equality',
    symbolicInputs: 36,
    assignmentsCovered: '68719476736',
    outputIdentities: 36,
    monomialProducts: 144,
    counts,
    phaseArgument: 'standard CX/CCX are phase-free permutation matrices',
  };
}
export function baseline(cert) {
  let cases = 0;
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      const a = 1 << i,
        b = 1 << j;
      assert.deepEqual(runBits(cert, a, b, 0), [a, b, multiply(a, b)]);
      cases++;
    }
  return {
    ok: true,
    cases,
    scope:
      'sampled basis operands, zero accumulator only; alone not a general circuit proof',
  };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  console.log(JSON.stringify(certify(certificate), null, 2));
