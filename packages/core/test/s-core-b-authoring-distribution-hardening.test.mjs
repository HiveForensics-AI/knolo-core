import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  buildDistributionFiles,
  checkCegFreshness,
  compileCegSource,
  hashBytes,
  loadKarBundle,
  parseCegSource,
  validateCegBuild,
} from '../dist/experimental/kar/authoring/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-distribution',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer may cancel within 30 days.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: supports
    to: cancellation
bindings:
  - concept: customer
    evidence: policy
  - concept: cancellation
    evidence: policy
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const graphBytes = new TextEncoder().encode(JSON.stringify(compiled.sidecar));
  return { image: image.bytes, sidecar: compiled.sidecar, graphBytes };
}

test('hashBytes and distribution entrypoints reject detached Uint8Arrays, forged views, non-plain inputs, and throwing getters', () => {
  const fx = makeFixture();
  const backing = new ArrayBuffer(fx.image.length);
  const detachedImage = new Uint8Array(backing);
  detachedImage.set(fx.image);
  detachArrayBuffer(backing);

  assert.throws(() => hashBytes(detachedImage), TypeError);
  assert.throws(() => hashBytes(Object.setPrototypeOf({}, Uint8Array.prototype)), TypeError);

  assert.equal(
    buildDistributionFiles({ image: detachedImage, graphBytes: fx.graphBytes, graph: fx.sidecar }).ok,
    false
  );
  assert.equal(buildDistributionFiles(null).ok, false);
  assert.equal(loadKarBundle(null).ok, false);
  assert.equal(checkCegFreshness(null).ok, false);
  assert.equal(validateCegBuild(null).ok, false);

  const throwing = {};
  Object.defineProperty(throwing, 'image', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.equal(buildDistributionFiles(throwing).ok, false);
  assert.equal(loadKarBundle(throwing).ok, false);
  assert.equal(checkCegFreshness(throwing).ok, false);
  assert.equal(validateCegBuild(throwing).ok, false);
});

test('buildDistributionFiles and loadKarBundle read image/graphBytes once and defensively copy bytes', () => {
  const fx = makeFixture();
  let imageReads = 0;
  let graphBytesReads = 0;
  const input = { graph: fx.sidecar };
  Object.defineProperty(input, 'image', {
    enumerable: true,
    get() {
      imageReads += 1;
      return imageReads === 1 ? fx.image : new Uint8Array([0]);
    },
  });
  Object.defineProperty(input, 'graphBytes', {
    enumerable: true,
    get() {
      graphBytesReads += 1;
      return graphBytesReads === 1 ? fx.graphBytes : new Uint8Array([0]);
    },
  });
  const built = buildDistributionFiles(input);
  assert.equal(built.ok, true);
  assert.equal(imageReads, 1);
  assert.equal(graphBytesReads, 1);

  let loadImageReads = 0;
  const loadInput = { graph: fx.sidecar, manifest: built.manifest, graphBytes: fx.graphBytes };
  Object.defineProperty(loadInput, 'image', {
    enumerable: true,
    get() {
      loadImageReads += 1;
      return loadImageReads === 1 ? fx.image : new Uint8Array([0]);
    },
  });
  const loaded = loadKarBundle(loadInput);
  assert.equal(loaded.ok, true);
  assert.equal(loadImageReads, 1);
});
