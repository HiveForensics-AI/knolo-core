import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diagnostic,
  hasErrors,
  sortDiagnostics,
} from '../dist/experimental/kar/authoring/diagnostics.js';

test('diagnostics rejects non-arrays, sparse holes, and mid-loop array length mutation', () => {
  for (const bad of [null, undefined, 'x', 123, {}]) {
    assert.throws(() => hasErrors(bad), TypeError);
    assert.throws(() => sortDiagnostics(bad), TypeError);
  }

  // Sparse array with local prototype hole leak (no global Array.prototype mutation).
  const holeProto = Object.create(Array.prototype);
  holeProto[1] = diagnostic('error', 'E1', 'p', 'leaked');
  // eslint-disable-next-line no-sparse-arrays
  const sparse = Object.setPrototypeOf(
    [diagnostic('info', 'I1', 'p', 'ok'), ,],
    holeProto
  );
  assert.throws(() => hasErrors(sparse), TypeError);
  assert.throws(() => sortDiagnostics(sparse), TypeError);

  // Huge sparse array must fail immediately without iterating millions of holes.
  const hugeSparse = new Array(10_000_000);
  assert.throws(() => hasErrors(hugeSparse), TypeError);
  assert.throws(() => sortDiagnostics(hugeSparse), TypeError);

  // Mid-traversal array length mutation via element getter.
  const mutating = [diagnostic('info', 'I1', 'p', 'a')];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push(diagnostic('error', 'E2', 'p', 'b'));
      return diagnostic('info', 'I1', 'p', 'a');
    },
  });
  assert.throws(() => hasErrors(mutating), TypeError);
  assert.throws(() => sortDiagnostics(mutating), TypeError);
});

test('diagnostics rejects prototype-stripped Errors, spoofed toStringTag, arguments, and inherited fields', () => {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  strippedError.severity = 'error';
  strippedError.code = 'E1';
  strippedError.path = 'p';
  strippedError.message = 'm';
  assert.throws(() => hasErrors([strippedError]), TypeError);
  assert.throws(() => sortDiagnostics([strippedError]), TypeError);

  const tagSpoofedError = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });
  tagSpoofedError.severity = 'error';
  tagSpoofedError.code = 'E1';
  tagSpoofedError.path = 'p';
  tagSpoofedError.message = 'm';
  assert.throws(() => hasErrors([tagSpoofedError]), TypeError);
  assert.throws(() => sortDiagnostics([tagSpoofedError]), TypeError);

  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  protoTagSpoofedError.severity = 'error';
  protoTagSpoofedError.code = 'E1';
  protoTagSpoofedError.path = 'p';
  protoTagSpoofedError.message = 'm';
  assert.throws(() => hasErrors([protoTagSpoofedError]), TypeError);
  assert.throws(() => sortDiagnostics([protoTagSpoofedError]), TypeError);

  const argsObj = (function () {
    return arguments;
  })();
  argsObj.severity = 'error';
  argsObj.code = 'E1';
  argsObj.path = 'p';
  argsObj.message = 'm';
  assert.throws(() => hasErrors([argsObj]), TypeError);
  assert.throws(() => sortDiagnostics([argsObj]), TypeError);

  // Inherited severity / fields via local prototype must be rejected.
  const inherited = Object.assign(
    Object.create({ severity: 'error', code: 'E1', path: 'p', message: 'm' }),
    {}
  );
  assert.throws(() => hasErrors([inherited]), TypeError);
  assert.throws(() => sortDiagnostics([inherited]), TypeError);

  // Custom prototypes whose parent prototype is null are rejected, while null-prototype records remain accepted.
  const customNullParent = Object.assign(Object.create(Object.create(null)), {
    severity: 'warning',
    code: 'W1',
    path: 'a',
    message: 'ok',
  });
  assert.throws(() => hasErrors([customNullParent]), TypeError);
  assert.throws(() => sortDiagnostics([customNullParent]), TypeError);
  const nullProtoDiag = Object.assign(Object.create(null), {
    severity: 'warning',
    code: 'W1',
    path: 'a',
    message: 'ok',
  });
  assert.equal(hasErrors([nullProtoDiag]), false);
  assert.deepEqual(sortDiagnostics([nullProtoDiag]), [
    { severity: 'warning', code: 'W1', path: 'a', message: 'ok' },
  ]);
});

test('sortDiagnostics snapshots each diagnostic field once and rejects invalid severities/iterators', () => {
  let codeReads = 0;
  let severityReads = 0;
  const entryA = {
    get severity() {
      severityReads += 1;
      return 'warning';
    },
    get code() {
      codeReads += 1;
      return 'B_CODE';
    },
    path: 'p',
    message: 'm',
  };
  const entryB = diagnostic('error', 'A_CODE', 'p', 'm');
  const entryC = diagnostic('info', 'C_CODE', 'p', 'm');

  const sorted = sortDiagnostics([entryA, entryB, entryC]);
  assert.equal(severityReads, 1);
  assert.equal(codeReads, 1);
  assert.deepEqual(
    sorted.map((item) => item.code),
    ['A_CODE', 'B_CODE', 'C_CODE']
  );

  // Custom Symbol.iterator on array must not be invoked by sortDiagnostics.
  const customIter = [diagnostic('info', 'I1', 'p', 'm')];
  Object.defineProperty(customIter, Symbol.iterator, {
    value() {
      throw new Error('iterator must not run');
    },
  });
  assert.equal(sortDiagnostics(customIter).length, 1);

  // Invalid severity rejected in constructor and helpers.
  assert.throws(() => diagnostic('fatal', 'E1', 'p', 'm'), TypeError);
  assert.throws(
    () =>
      hasErrors([{ severity: 'fatal', code: 'E1', path: 'p', message: 'm' }]),
    TypeError
  );
  assert.throws(
    () =>
      sortDiagnostics([
        { severity: 'fatal', code: 'E1', path: 'p', message: 'm' },
      ]),
    TypeError
  );
});
