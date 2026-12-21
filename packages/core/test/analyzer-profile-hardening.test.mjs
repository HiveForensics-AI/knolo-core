import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from '../dist/index.js';

test('analyzerProfileDigest reads each profile field once to prevent TOCTOU digest forgery and BigInt crash', () => {
  const base = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
  const expectedDigest = analyzerProfileDigest(base);

  let exactReads = 0;
  let pathReads = 0;
  const toctouProfile = {
    id: base.id,
    version: base.version,
    unicode: base.unicode,
    identifier: base.identifier,
    get exactToken() {
      exactReads += 1;
      return exactReads === 1 ? true : false;
    },
    get pathTokens() {
      pathReads += 1;
      return pathReads === 1 ? true : 1n;
    },
  };

  assert.equal(analyzerProfileDigest(toctouProfile), expectedDigest);
  assert.equal(exactReads, 1);
  assert.equal(pathReads, 1);
});

test('analyzerProfileDigest rejects non-enumerable key smuggling and non-plain profile objects while allowing null-prototype objects', () => {
  const base = resolveAnalyzerProfile('knolo-analyzer/code-typescript-v1');
  const expectedDigest = analyzerProfileDigest(base);

  // Non-enumerable required key paired with an extra enumerable key must be rejected.
  const smuggled = {
    id: base.id,
    version: base.version,
    unicode: base.unicode,
    identifier: base.identifier,
    pathTokens: base.pathTokens,
    smuggledExtra: 'injected',
  };
  Object.defineProperty(smuggled, 'exactToken', {
    value: true,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  assert.throws(() => analyzerProfileDigest(smuggled), /Invalid analyzer profile/i);

  // Non-plain objects carrying the 6 own properties must be rejected.
  for (const nonPlain of [
    Object.assign(new Date(), base),
    Object.assign(new Map(), base),
    Object.assign(Object.create({ inherited: true }), base),
  ]) {
    assert.throws(() => analyzerProfileDigest(nonPlain), /Invalid analyzer profile/i);
  }

  // Null-prototype plain object with the 6 own enumerable fields remains accepted.
  const nullProto = Object.assign(Object.create(null), base);
  assert.equal(analyzerProfileDigest(nullProto), expectedDigest);
});
