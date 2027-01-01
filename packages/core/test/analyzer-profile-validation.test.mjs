import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANALYZER_PROFILES,
  analyzerProfileDigest,
  buildPack,
  mountPack,
  resolveAnalyzerProfile,
  serializePackV4,
} from '../dist/index.js';

const PROTOTYPE_KEYS = [
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  '__proto__',
];

test('resolveAnalyzerProfile returns the default and built-in own profiles', () => {
  assert.deepEqual(
    resolveAnalyzerProfile(),
    ANALYZER_PROFILES['knolo-analyzer/en-technical-v1']
  );
  for (const id of Object.keys(ANALYZER_PROFILES)) {
    const profile = resolveAnalyzerProfile(id);
    assert.equal(profile.id, id);
    assert.match(analyzerProfileDigest(profile), /^sha256-[0-9a-f]{64}$/);
  }
});

test('resolveAnalyzerProfile rejects Object.prototype keys in direct, buildPack, and serializePackV4 calls', async () => {
  const docs = [{ id: 'doc-1', text: 'hello world' }];
  const pack = await mountPack({ src: await buildPack(docs) });

  for (const key of PROTOTYPE_KEYS) {
    assert.throws(
      () => resolveAnalyzerProfile(key),
      /Unknown analyzer profile/,
      `expected resolveAnalyzerProfile(${key}) to throw`
    );
    await assert.rejects(
      () => buildPack(docs, { analyzer: key }),
      /Unknown analyzer profile/,
      `expected buildPack with analyzer ${key} to reject`
    );
    const tampered = { ...pack, meta: { ...pack.meta, analyzer: { id: key, version: 1, digest: 'sha256-0' } } };
    assert.throws(
      () => serializePackV4(tampered, docs),
      /Unknown analyzer profile/,
      `expected serializePackV4 with analyzer ${key} to throw`
    );
  }
});

test('resolveAnalyzerProfile rejects unknown and non-string profile ids safely', () => {
  assert.throws(() => resolveAnalyzerProfile(null), /Unknown analyzer profile: null\./);
  assert.throws(() => resolveAnalyzerProfile(Symbol('x')), /Unknown analyzer profile: symbol\./);
  for (const bad of ['knolo-analyzer/unknown-v1', '', 42, {}, Object.create(null)]) {
    assert.throws(
      () => resolveAnalyzerProfile(bad),
      /Unknown analyzer profile/,
      'expected invalid analyzer profile id to throw'
    );
  }
});
