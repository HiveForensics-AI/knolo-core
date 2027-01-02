import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import {
  compileCegSource,
  interpretCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const encoder = new TextEncoder();

function baseSource(authority) {
  return {
    format: 'ceg-source-1',
    concepts: { a: {} },
    evidence: { e1: { source: 'policy.md' } },
    relations: [],
    bindings: [
      {
        concept: 'a',
        evidence: 'e1',
        requirements: ['r1'],
        authority,
      },
    ],
    requirements: ['r1'],
  };
}

test('interpretCegSource rejects -0 binding authority and accepts 0', () => {
  const negZero = interpretCegSource(baseSource(-0), CEG_LIMITS);
  assert.equal(negZero.ok, false);
  assert.ok(
    negZero.diagnostics.some(
      (d) =>
        d.code === 'CEG_INVALID_AUTHORITY' && d.path === 'bindings[0].authority'
    )
  );

  for (const okAuthority of [0, 80, -1]) {
    const res = interpretCegSource(baseSource(okAuthority), CEG_LIMITS);
    assert.equal(res.ok, true, JSON.stringify(res.diagnostics));
    assert.equal(
      Object.is(res.source.bindings[0].authority, okAuthority),
      true
    );
  }
});

test('parseCegSource rejects -0 binding authority in JSON and YAML', () => {
  const jsonText = JSON.stringify({
    format: 'ceg-source-1',
    concepts: { a: {} },
    evidence: { e1: { source: 'policy.md' } },
    relations: [],
    bindings: [
      { concept: 'a', evidence: 'e1', requirements: ['r1'], authority: 0 },
    ],
    requirements: ['r1'],
  }).replace('"authority":0', '"authority":-0');

  const jsonRes = parseCegSource(jsonText);
  assert.equal(jsonRes.ok, false);
  assert.ok(
    jsonRes.diagnostics.some(
      (d) =>
        d.code === 'CEG_INVALID_AUTHORITY' && d.path === 'bindings[0].authority'
    )
  );

  const yamlText = `format: ceg-source-1
concepts:
  a:
    label: Alpha
evidence:
  e1:
    source: policy.md
bindings:
  - concept: a
    evidence: e1
    requirements:
      - r1
    authority: -0
requirements:
  - r1
`;
  const yamlRes = parseCegSource(yamlText);
  assert.equal(yamlRes.ok, false);
  assert.ok(
    yamlRes.diagnostics.some(
      (d) =>
        d.code === 'CEG_INVALID_AUTHORITY' && d.path === 'bindings[0].authority'
    )
  );
});

test('compileCegSource returns CEG_INVALID_AUTHORITY instead of throwing on -0 authority', () => {
  const image = createKnowledgeImageV5({
    actor: 'ceg-model-neg-zero-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Policy text.'),
        meta: { source: 'policy.md' },
      },
    ],
  });

  const compiled = compileCegSource({
    source: baseSource(-0),
    image,
  });
  assert.equal(compiled.ok, false);
  assert.ok(
    compiled.diagnostics.some(
      (d) =>
        d.code === 'CEG_INVALID_AUTHORITY' && d.path === 'bindings[0].authority'
    )
  );
});

test('compileCegSource accepts the negative authority that the source format allows', () => {
  const image = createKnowledgeImageV5({
    actor: 'ceg-model-negative-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Policy text.'),
        meta: { source: 'policy.md' },
      },
    ],
  });

  const ids = [-1, -100, 0].map((authority) => {
    const compiled = compileCegSource({ source: baseSource(authority), image });
    assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
    const [binding] = compiled.sidecar.graph.bindings;
    assert.equal(binding.authority, authority);
    return binding.id;
  });
  assert.equal(new Set(ids).size, 3);
});
