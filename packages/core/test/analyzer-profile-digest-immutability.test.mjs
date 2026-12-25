import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANALYZER_PROFILES,
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from '../dist/index.js';

test('analyzerProfileDigest is key-order canonical, validates own profile fields, and resolveAnalyzerProfile isolates globals', () => {
  const canonical = resolveAnalyzerProfile('knolo-analyzer/en-technical-v1');
  const expectedDigest = analyzerProfileDigest(canonical);

  // Reordered own keys must produce the identical canonical digest.
  const reordered = {
    pathTokens: canonical.pathTokens,
    exactToken: canonical.exactToken,
    identifier: canonical.identifier,
    unicode: canonical.unicode,
    version: canonical.version,
    id: canonical.id,
  };
  assert.equal(analyzerProfileDigest(reordered), expectedDigest);

  // Mutating the returned profile must not corrupt ANALYZER_PROFILES or future calls.
  canonical.exactToken = false;
  assert.equal(
    resolveAnalyzerProfile('knolo-analyzer/en-technical-v1').exactToken,
    true
  );
  assert.equal(
    ANALYZER_PROFILES['knolo-analyzer/en-technical-v1'].exactToken,
    true
  );

  // Undefined, null, prototype-only, extra-key, or malformed profiles must fail closed.
  for (const bad of [
    undefined,
    null,
    {},
    Object.create(resolveAnalyzerProfile()),
    { ...resolveAnalyzerProfile(), extra: 1 },
    { ...resolveAnalyzerProfile(), id: 'knolo-analyzer/unknown-v1' },
    { ...resolveAnalyzerProfile(), version: 2 },
    { ...resolveAnalyzerProfile(), exactToken: 'true' },
  ]) {
    assert.throws(
      () => analyzerProfileDigest(bad),
      /Invalid analyzer profile/i
    );
  }
});
