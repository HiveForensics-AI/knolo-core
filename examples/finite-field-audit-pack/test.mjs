import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseline,
  certificate,
  certify,
  multiply,
  runBits,
} from './check-circuit.mjs';
test('baseline 144 operand basis pairs', () =>
  assert.equal(baseline(certificate).cases, 144));
test('exact 36-variable Boolean certificate includes arbitrary accumulator', () =>
  assert.equal(certify(certificate).outputIdentities, 36));
test('independent concrete convolution at nonzero accumulators', () => {
  for (let i = 0; i < 64; i++) {
    const a = (i * 67) & 4095,
      b = (i * 193 + 17) & 4095,
      z = (i * 97 + 5) & 4095;
    assert.deepEqual(runBits(certificate, a, b, z), [a, b, z ^ multiply(a, b)]);
  }
});
test('wrong requested modulus rejected', () =>
  assert.throws(() => certify(certificate, 0x1009)));
test('gate corruption rejected', () => {
  const bad = structuredClone(certificate);
  const idx = bad.gates.findIndex((g) => g[0] === 'CCX');
  bad.gates.splice(idx, 1);
  assert.throws(() => certify(bad));
});
test('phase gate and aliasing rejected', () => {
  const bad = structuredClone(certificate);
  bad.gates.push(['RCCX', 0, 12, 24]);
  assert.throws(() => certify(bad));
  bad.gates.pop();
  bad.gates.push(['CX', 0, 0]);
  assert.throws(() => certify(bad));
});
