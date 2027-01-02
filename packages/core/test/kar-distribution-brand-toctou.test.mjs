import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  buildDistributionFiles,
  compileCegSource,
  loadKarBundle,
  validateCegBuild,
} from '../dist/experimental/kar/authoring/index.js';

const NOOP = () => {};

function makeFixture() {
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
  return {
    image,
    compiled,
    graphBytes,
    manifest: dist.manifest,
    build: compiled.buildInfo,
  };
}

function stripProto(value, extra = {}) {
  Object.setPrototypeOf(value, null);
  return Object.assign(value, extra);
}

test('loadKarBundle rejects non-cloneable null-proto Error with spoofed Symbol.toStringTag and exotic built-ins at plain-object gate', () => {
  const { image, compiled, graphBytes, manifest } = makeFixture();

  // Previously bypassed hasErrorBrand on Node 22 because structuredClone threw DataCloneError (fail-open)
  // and reached format validation (path: 'format') instead of failing isPlain() (path: '').
  const nonCloneableError = stripProto(
    new Error('non-cloneable', { cause: () => {} }),
    {
      format: manifest.format,
      image: manifest.image,
      kar: manifest.kar,
      [Symbol.toStringTag]: 'Object',
    }
  );
  const errRes = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest: nonCloneableError,
    graphBytes,
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');
  assert.equal(
    errRes.diagnostics[0].path,
    '',
    'non-cloneable Error must be rejected by isPlain() at path "" before format checks'
  );

  // Additional prototype-stripped exotic built-ins must also fail at isPlain() (path: '').
  const rejected = Promise.reject(new Error('rejected-fixture'));
  rejected.catch(NOOP);
  const exotics = [
    stripProto(new DOMException('dom')),
    Object.setPrototypeOf(new DOMException('dom-obj'), Object.prototype),
    stripProto(new WeakRef({})),
    stripProto(new FinalizationRegistry(NOOP)),
    stripProto(rejected),
    stripProto(new URL('https://example.com')),
    stripProto(new URLSearchParams('a=1')),
    stripProto(new AbortController()),
    stripProto(new AbortController().signal),
    stripProto(new Blob(['x'])),
    stripProto(new Map().entries()),
    stripProto(new Set().values()),
    ...(typeof process.getBuiltinModule === 'function'
      ? [stripProto((async function* () {})())]
      : []),
    stripProto(vm.runInNewContext('new WeakRef({})')),
  ];

  for (const exotic of exotics) {
    Object.assign(exotic, {
      format: manifest.format,
      image: manifest.image,
      kar: manifest.kar,
    });
    const res = loadKarBundle({
      image: image.bytes,
      graph: compiled.sidecar,
      manifest: exotic,
      graphBytes,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');
    assert.equal(
      res.diagnostics[0].path,
      '',
      'exotic built-in must be rejected by isPlain() at path ""'
    );
  }

  // Plain object carrying DOMException-like field names must not false-positive.
  const okWithDomLikeFields = loadKarBundle({
    image: image.bytes,
    graph: compiled.sidecar,
    manifest,
    graphBytes,
    name: 'x',
    message: 'y',
    code: 1,
  });
  assert.equal(okWithDomLikeFields.ok, true);
});

test('validateCegBuild validates graph sidecar once without TOCTOU double-read and snapshots build record once', () => {
  const { image, compiled, build } = makeFixture();

  let graphPropReads = 0;
  const toctouSidecar = { ...compiled.sidecar };
  Object.defineProperty(toctouSidecar, 'graph', {
    enumerable: true,
    configurable: true,
    get() {
      graphPropReads += 1;
      return graphPropReads === 1 ? compiled.sidecar.graph : { tampered: true };
    },
  });

  let semanticRootReads = 0;
  const toctouBuild = {
    format: build.format,
    identity: {
      sidecarDigest: build.identity.sidecarDigest,
      image: { ...build.identity.image },
      get semanticRoot() {
        semanticRootReads += 1;
        return semanticRootReads === 1
          ? build.identity.semanticRoot
          : `sha256-${'0'.repeat(64)}`;
      },
    },
  };

  const res = validateCegBuild({
    image: image.bytes,
    graph: toctouSidecar,
    build: toctouBuild,
  });
  assert.equal(res.ok, true);
  assert.equal(
    graphPropReads,
    1,
    `expected graph to be read once, got ${graphPropReads}`
  );
  assert.equal(
    semanticRootReads,
    1,
    `expected build.identity.semanticRoot to be read once, got ${semanticRootReads}`
  );

  // Revoked Proxy build or graph fails closed cleanly without throwing.
  const { proxy: revokedBuild, revoke: revokeBuild } = Proxy.revocable(
    build,
    {}
  );
  revokeBuild();
  const revRes = validateCegBuild({
    image: image.bytes,
    graph: compiled.sidecar,
    build: revokedBuild,
  });
  assert.equal(revRes.ok, false);
});

test('distribution.ts avoids Node-24 Error.isError and structuredClone brand fallbacks', async () => {
  const srcPath = fileURLToPath(
    new URL(
      '../src/experimental/kar/authoring/distribution.ts',
      import.meta.url
    )
  );
  const source = await readFile(srcPath, 'utf8');
  assert.equal(source.includes('Error.isError'), false);
  assert.equal(source.includes('ERROR_IS_ERROR'), false);
  assert.equal(source.includes('structuredClone'), false);
});
