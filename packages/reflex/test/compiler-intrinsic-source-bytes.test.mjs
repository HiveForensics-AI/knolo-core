import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildReflexImageV1, REFLEX_SCHEMA_VERSIONS } from '../dist/index.js';

function makeMinimalInput(sources) {
  return {
    namespace: 'support',
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        key: 'support.a0',
        type: 'procedure',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['step support.a0'] },
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'bundle.main',
        namespace: 'support',
        requiredAtomKeys: ['support.a0'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
    sources,
  };
}

test('buildReflexImageV1 snapshots source bytes once via intrinsic TypedArray slots', () => {
  const payload = new TextEncoder().encode('refund policy evidence');

  // Cross-realm Uint8Array must be accepted
  const crossRealmBytes = vm.runInNewContext('new Uint8Array(src)', {
    src: payload,
  });
  assert.equal(crossRealmBytes instanceof Uint8Array, false);
  const built = buildReflexImageV1(
    makeMinimalInput([{ bytes: crossRealmBytes, meta: { title: 'policy' } }])
  );
  assert.ok(built.behaviorRoot.startsWith('sha256-'));

  // Detached Uint8Array must be rejected
  const detachedBuf = new ArrayBuffer(8);
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => buildReflexImageV1(makeMinimalInput([{ bytes: detachedView }])),
    /source bytes must be a Uint8Array/i
  );

  // Single-read TOCTOU guard: source.bytes getter must only be invoked once
  let reads = 0;
  const toctouSource = {};
  Object.defineProperty(toctouSource, 'bytes', {
    enumerable: true,
    get() {
      reads += 1;
      if (reads === 1) return payload;
      throw new Error('TOCTOU second read of source.bytes');
    },
  });
  const builtOnce = buildReflexImageV1(makeMinimalInput([toctouSource]));
  assert.equal(reads, 1);
  assert.ok(builtOnce.behaviorRoot.startsWith('sha256-'));
});
