import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  buildDistributionFiles,
  checkCegFreshness,
  compileCegSource,
  hashBytes,
  loadKarBundle,
} from '../dist/experimental/kar/authoring/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-dist-integrity',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract allows termination with 30 days notice.'),
        meta: { source: 'policy.md' },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Exceptions require written executive approval.'),
        meta: { source: 'exceptions.md' },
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

  const otherCompiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { terminate: { label: 'Terminate (Alt)' } },
      evidence: { e2: { objectId: image.objects[1].id } },
      relations: [],
      bindings: [
        { concept: 'terminate', evidence: 'e2', requirements: ['approval'] },
      ],
      requirements: ['approval'],
    },
  });
  assert.equal(otherCompiled.ok, true);

  return {
    image,
    sidecar: compiled.sidecar,
    otherSidecar: otherCompiled.sidecar,
  };
}

test('buildDistributionFiles rejects invalid UTF-8, invalid JSON, non-sidecar JSON, and mismatched sidecar graphBytes', () => {
  const { image, sidecar, otherSidecar } = makeFixture();
  const encoder = new TextEncoder();

  const cases = [
    { name: 'invalid UTF-8', bytes: new Uint8Array([0xff, 0xfe, 0xfd]) },
    { name: 'invalid JSON', bytes: encoder.encode('{not-json') },
    { name: 'non-sidecar JSON', bytes: encoder.encode('{"hello":"world"}') },
    {
      name: 'different KAR sidecar',
      bytes: encoder.encode(JSON.stringify(otherSidecar)),
    },
  ];

  for (const entry of cases) {
    const res = buildDistributionFiles({
      image: image.bytes,
      graph: sidecar,
      graphBytes: entry.bytes,
    });
    assert.equal(res.ok, false, `expected failure for ${entry.name}`);
    assert.equal(res.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH', entry.name);
  }

  // Pretty-printed JSON representing the exact same sidecar must succeed.
  const prettyBytes = encoder.encode(`${JSON.stringify(sidecar, null, 2)}\n`);
  const valid = buildDistributionFiles({
    image: image.bytes,
    graph: sidecar,
    graphBytes: prettyBytes,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.manifest.kar.sha256, hashBytes(prettyBytes));
});

test('buildDistributionFiles rejects sidecars with unresolved evidence bindings', () => {
  const { image, sidecar } = makeFixture();
  const forged = structuredClone(sidecar);
  forged.graph.bindings[0].evidenceId = `sha256-${'f'.repeat(64)}`;
  const forgedBytes = new TextEncoder().encode(JSON.stringify(forged));

  const res = buildDistributionFiles({
    image: image.bytes,
    graph: forged,
    graphBytes: forgedBytes,
  });
  assert.equal(res.ok, false);
  assert.equal(res.diagnostics[0].code, 'CEG_EVIDENCE_NOT_FOUND');
});

test('loadKarBundle rejects graphBytes that hash-match a forged manifest but do not decode to graph', () => {
  const { image, sidecar, otherSidecar } = makeFixture();
  const encoder = new TextEncoder();
  const validBytes = encoder.encode(JSON.stringify(sidecar));
  const dist = buildDistributionFiles({
    image: image.bytes,
    graph: sidecar,
    graphBytes: validBytes,
  });
  assert.equal(dist.ok, true);

  const forgedCases = [
    { name: 'invalid UTF-8', bytes: new Uint8Array([0xff, 0xfe]) },
    { name: 'invalid JSON', bytes: encoder.encode('not valid json') },
    { name: 'non-sidecar JSON', bytes: encoder.encode('{"foo":1}') },
    {
      name: 'different KAR sidecar',
      bytes: encoder.encode(JSON.stringify(otherSidecar)),
    },
  ];

  for (const entry of forgedCases) {
    const forgedManifest = structuredClone(dist.manifest);
    forgedManifest.kar.sha256 = hashBytes(entry.bytes);
    const loaded = loadKarBundle({
      image: image.bytes,
      graph: sidecar,
      manifest: forgedManifest,
      graphBytes: entry.bytes,
    });
    assert.equal(loaded.ok, false, `expected loadKarBundle failure for ${entry.name}`);
    assert.equal(loaded.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH', entry.name);
  }

  // Matching pretty-printed graphBytes with matching manifest digest succeeds.
  const prettyBytes = encoder.encode(`${JSON.stringify(sidecar, null, 2)}\n`);
  const prettyDist = buildDistributionFiles({
    image: image.bytes,
    graph: sidecar,
    graphBytes: prettyBytes,
  });
  assert.equal(prettyDist.ok, true);
  const loadedPretty = loadKarBundle({
    image: image.bytes,
    graph: sidecar,
    manifest: prettyDist.manifest,
    graphBytes: prettyBytes,
  });
  assert.equal(loadedPretty.ok, true);
});

test('checkCegFreshness validates resolved and unresolved evidence bindings with Set lookup', () => {
  const encoder = new TextEncoder();
  const count = 30;
  const objects = [];
  const evidence = {};
  const bindings = [];
  for (let i = 0; i < count; i += 1) {
    objects.push({
      kind: 'chunk',
      bytes: encoder.encode(`Policy clause number ${i}.`),
      meta: { source: `doc-${i}.md` },
    });
  }
  const image = createKnowledgeImageV5({
    actor: 'kar-dist-set-lookup',
    sequence: 1,
    objects,
  });
  for (let i = 0; i < count; i += 1) {
    const key = `e${i}`;
    evidence[key] = { objectId: image.objects[i].id };
    bindings.push({ concept: 'policy', evidence: key, requirements: ['req'] });
  }
  const compiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { policy: { label: 'Policy' } },
      evidence,
      relations: [],
      bindings,
      requirements: ['req'],
    },
  });
  assert.equal(compiled.ok, true);

  const fresh = checkCegFreshness({
    image: image.bytes,
    graph: compiled.sidecar,
  });
  assert.equal(fresh.ok, true);

  const broken = structuredClone(compiled.sidecar);
  broken.graph.bindings[count - 1].evidenceId = `sha256-${'0'.repeat(64)}`;
  const stale = checkCegFreshness({
    image: image.bytes,
    graph: broken,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.diagnostics[0].code, 'CEG_EVIDENCE_NOT_FOUND');
});
