import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  createCegSource,
  mergeCegSources,
} from '../dist/experimental/kar/authoring/index.js';

function chunk(source, text) {
  return {
    kind: 'chunk',
    bytes: new TextEncoder().encode(text),
    meta: { source },
  };
}

const image = createKnowledgeImageV5({
  actor: 'ceg-merge-test',
  sequence: 1,
  objects: [
    chunk('policy.txt', 'Customers may cancel within 30 days.'),
    chunk('eu.txt', 'EU customers may cancel within 14 days.'),
  ],
}).bytes;

/** One author file: a customer group that may cancel, and the rule it needs. */
function authored(prefix, source) {
  return createCegSource()
    .concept(`${prefix}customer`)
    .concept(`${prefix}cancellation`)
    .evidence(`${prefix}policy`, { source })
    .relation(`${prefix}customer`, 'permits', `${prefix}cancellation`)
    .bind(`${prefix}cancellation`, {
      evidence: `${prefix}policy`,
      requirements: ['cancel-rule'],
    })
    .requirement('cancel-rule');
}

function duplicates(source) {
  return compileCegSource({ source, image }).diagnostics.filter(
    (item) => item.code === 'CEG_DUPLICATE_REQUIREMENT'
  );
}

test('mergeCegSources joins parts that declare the same requirement', () => {
  const parts = [
    authored('', 'policy.txt').build().source,
    authored('eu-', 'eu.txt').build().source,
  ];
  for (const source of parts) {
    assert.equal(compileCegSource({ source, image }).ok, true);
  }

  const merged = mergeCegSources(parts);
  assert.deepEqual(merged.diagnostics, []);
  assert.deepEqual(merged.source.requirements, ['cancel-rule']);
  const compiled = compileCegSource({ source: merged.source, image });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  assert.equal(compiled.sidecar.graph.bindings.length, 2);
});

test('buildFrom joins a requirement the base source already declares', () => {
  const base = authored('', 'policy.txt').requirement('notice').build().source;
  const extended = authored('eu-', 'eu.txt').buildFrom(base);
  assert.deepEqual(extended.diagnostics, []);
  assert.deepEqual(extended.source.requirements, ['cancel-rule', 'notice']);
  const compiled = compileCegSource({ source: extended.source, image });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
});

test('a requirement repeated inside one part is still an error', () => {
  const repeated = authored('', 'policy.txt').requirement('cancel-rule');
  assert.equal(duplicates(repeated.build().source).length, 1);
  const { source } = mergeCegSources([repeated.build().source]);
  assert.equal(duplicates(source).length, 1);
});
