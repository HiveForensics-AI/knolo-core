import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  buildDistributionFiles,
  compileCegSource,
  loadKarBundle,
} from '../dist/experimental/kar/authoring/index.js';

function makeValidBundle() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract allows termination.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const compiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { terminate: { label: 'Terminate' } },
      evidence: { e1: { objectId: image.objects[0].id } },
      relations: [],
      bindings: [
        { concept: 'terminate', evidence: 'e1', requirements: ['notice'] },
      ],
      requirements: ['notice'],
    },
  });
  assert.equal(compiled.ok, true);
  const graphBytes = new TextEncoder().encode(JSON.stringify(compiled.sidecar));
  const dist = buildDistributionFiles({
    image: image.bytes,
    graph: compiled.sidecar,
    graphBytes,
  });
  assert.equal(dist.ok, true);
  return { image, compiled, graphBytes, manifest: dist.manifest };
}

function makeArguments() {
  return arguments;
}

function withNullProtoBuiltIn(instance, props) {
  Object.setPrototypeOf(instance, null);
  return Object.assign(instance, props);
}

test('loadKarBundle snapshots manifest in a single pass and isolates returned manifest from getter TOCTOU', () => {
  const { image, compiled, graphBytes, manifest } = makeValidBundle();

  let imageReads = 0;
  let shaReads = 0;
  const forgedSha = `sha256-${'f'.repeat(64)}`;

  const toctouImage = {
    file: manifest.image.file,
    stateRoot: manifest.image.stateRoot,
    objectRoot: manifest.image.objectRoot,
    commitDigest: manifest.image.commitDigest,
    knowledgeRoot: manifest.image.knowledgeRoot,
    get sha256() {
      shaReads += 1;
      if (shaReads === 1) return manifest.image.sha256;
      throw new Error('sha256 should not be read more than once');
    },
  };

  const toctouManifest = {
    format: manifest.format,
    get image() {
      imageReads += 1;
      if (imageReads === 1) return toctouImage;
      return { ...manifest.image, sha256: forgedSha };
    },
    kar: { ...manifest.kar },
  };

  const loaded = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: toctouManifest,
    graphBytes,
  });
  assert.equal(loaded.ok, true);
  assert.equal(imageReads, 1);
  assert.equal(shaReads, 1);
  assert.deepEqual(loaded.manifest, manifest);
  assert.notEqual(loaded.manifest, toctouManifest);
  assert.notEqual(loaded.manifest.image, toctouImage);
  assert.equal(loaded.manifest.image.sha256, manifest.image.sha256);
});

test('loadKarBundle rejects exotic built-ins, prototype-stripped Errors, and custom class instances in manifest', () => {
  const { image, compiled, graphBytes, manifest } = makeValidBundle();

  class CustomManifest {
    constructor(base) {
      Object.assign(this, base);
    }
  }

  const argsManifest = Object.assign(makeArguments(), manifest);
  const strippedError = withNullProtoBuiltIn(new Error('boom'), {
    format: manifest.format,
    image: manifest.image,
    kar: manifest.kar,
  });
  const spoofedTagError = withNullProtoBuiltIn(new Error('spoof'), {
    format: manifest.format,
    image: manifest.image,
    kar: manifest.kar,
    [Symbol.toStringTag]: 'Object',
  });

  const nonPlainTopLevel = [
    new CustomManifest(manifest),
    argsManifest,
    Object.assign(new Error('err'), manifest),
    strippedError,
    spoofedTagError,
    withNullProtoBuiltIn(new Date(0), manifest),
    withNullProtoBuiltIn(new Map(), manifest),
    withNullProtoBuiltIn(new Set(), manifest),
    withNullProtoBuiltIn(/pattern/, manifest),
    withNullProtoBuiltIn(new Uint8Array(0), manifest),
  ];

  for (const badManifest of nonPlainTopLevel) {
    const res = loadKarBundle({
      image: image.bytes,
      graph: compiled.sidecar,
      manifest: badManifest,
      graphBytes,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');
  }

  const badNestedImage = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: {
      format: manifest.format,
      image: withNullProtoBuiltIn(new Error('nested'), {
        ...manifest.image,
        [Symbol.toStringTag]: 'Object',
      }),
      kar: manifest.kar,
    },
    graphBytes,
  });
  assert.equal(badNestedImage.ok, false);
  assert.equal(badNestedImage.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

  // Null-prototype plain objects remain accepted.
  const nullProtoManifest = Object.assign(Object.create(null), {
    format: manifest.format,
    image: Object.assign(Object.create(null), manifest.image),
    kar: Object.assign(Object.create(null), manifest.kar),
  });
  const validNullProto = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: nullProtoManifest,
    graphBytes,
  });
  assert.equal(validNullProto.ok, true);
});

test('loadKarBundle fails closed on throwing manifest getters, revoked proxies, and hidden/symbol keys', () => {
  const { image, compiled, graphBytes, manifest } = makeValidBundle();

  const throwingGetter = {
    format: manifest.format,
    image: {
      ...manifest.image,
      get sha256() {
        throw new Error('getter boom');
      },
    },
    kar: manifest.kar,
  };
  const rGetter = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: throwingGetter,
    graphBytes,
  });
  assert.equal(rGetter.ok, false);
  assert.equal(rGetter.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

  const { proxy: revokedManifest, revoke } = Proxy.revocable(manifest, {});
  revoke();
  const rRevoked = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: revokedManifest,
    graphBytes,
  });
  assert.equal(rRevoked.ok, false);
  assert.equal(rRevoked.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

  const withSymbol = { ...manifest, [Symbol('extra')]: true };
  const rSymbol = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: withSymbol,
    graphBytes,
  });
  assert.equal(rSymbol.ok, false);
  assert.equal(rSymbol.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

  const withNonEnum = { ...manifest };
  Object.defineProperty(withNonEnum, 'hidden', {
    value: 'x',
    enumerable: false,
  });
  const rNonEnum = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: withNonEnum,
    graphBytes,
  });
  assert.equal(rNonEnum.ok, false);
  assert.equal(rNonEnum.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');
});
