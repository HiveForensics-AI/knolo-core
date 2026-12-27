import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCegEvidence,
  createCegSource,
  emitCegSourceYaml,
  mergeCegSources,
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('CegSourceBuilder, addCegEvidence, and mergeCegSources reject reserved prototype keys', () => {
  const builtConcept = createCegSource().concept('__proto__', { label: 'x' }).build();
  assert.ok(builtConcept.diagnostics.some((d) => d.code === 'CEG_INVALID_IDENTIFIER'));

  const builtEvidence = createCegSource().evidence('__proto__', { source: 'a.md' }).build();
  assert.ok(builtEvidence.diagnostics.some((d) => d.code === 'CEG_INVALID_IDENTIFIER'));

  const empty = createCegSource().build().source;
  const addedEv = addCegEvidence(empty, '__proto__', { source: 'a.md' });
  assert.ok(addedEv.diagnostics.some((d) => d.code === 'CEG_INVALID_IDENTIFIER'));

  const merged = mergeCegSources([
    { concepts: JSON.parse('{"__proto__":{"label":"x"}}') },
  ]);
  assert.ok(merged.diagnostics.some((d) => d.code === 'CEG_INVALID_IDENTIFIER'));
});

test('emitCegSourceYaml quotes control characters, tabs, newlines, and leading YAML block indicators for safe round-trip', () => {
  const built = createCegSource()
    .concept('policy', {
      label: 'first line\n  - injected',
      note: 'col1\tcol2',
    })
    .requirement('- item')
    .requirement('-')
    .build();
  assert.equal(built.diagnostics.length, 0);

  const yaml = emitCegSourceYaml(built.source);
  const parsedDoc = parseAuthoringDocument(yaml);
  assert.equal(parsedDoc.ok, true, JSON.stringify(parsedDoc.diagnostics));
  assert.equal(parsedDoc.value.concepts.policy.label, 'first line\n  - injected');
  assert.equal(parsedDoc.value.concepts.policy.note, 'col1\tcol2');
  assert.deepEqual(parsedDoc.value.requirements, ['-', '- item']);

  // Leading YAML block indicator in a valid CEG label round-trips cleanly through parseCegSource too.
  const dashBuilt = createCegSource()
    .concept('policy', { label: '- leading dash', note: '? leading question' })
    .build();
  const dashReparsed = parseCegSource(emitCegSourceYaml(dashBuilt.source));
  assert.equal(dashReparsed.ok, true, JSON.stringify(dashReparsed.diagnostics));
  assert.equal(dashReparsed.source.concepts.policy.label, '- leading dash');
  assert.equal(dashReparsed.source.concepts.policy.note, '? leading question');
});

test('CegSourceBuilder.evidence clones selector inputs and mergeCegSources fails closed on non-object parts', () => {
  const selector = { meta: { source: 'original.md' } };
  const builder = createCegSource().evidence('clause', selector);
  selector.meta.source = 'tampered.md';
  const built = builder.build();
  assert.equal(built.source.evidence.clause.meta.source, 'original.md');

  const mergedNull = mergeCegSources([null]);
  assert.ok(mergedNull.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const mergedNonArray = mergeCegSources(null);
  assert.ok(mergedNonArray.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));
});
