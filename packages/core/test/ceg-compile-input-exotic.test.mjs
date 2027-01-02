import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { compileCegSource } from '../dist/experimental/kar/authoring/compile.js';

test('compileCegSource fails closed on null, non-plain, and reparented exotic inputs', () => {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('Contract rule.'), meta: { source: 'doc.md' } }],
  });
  const source = {
    format: 'ceg-source-1',
    concepts: { rule: { label: 'Rule' } },
    evidence: { e1: { objectId: image.objects[0].id } },
    relations: [],
    bindings: [{ concept: 'rule', evidence: 'e1', requirements: ['req'] }],
    requirements: ['req'],
  };

  for (const bad of [
    null,
    undefined,
    'bad',
    [],
    Object.assign(Object.setPrototypeOf(new Date(), Object.prototype), { source, image: image.bytes }),
    Object.assign(Object.setPrototypeOf(new Map(), Object.prototype), { source, image: image.bytes }),
    Object.assign(Object.create({ source, image: image.bytes }), {}),
  ]) {
    const res = compileCegSource(bad);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  }

  const ok = compileCegSource({ source, image: image.bytes });
  assert.equal(ok.ok, true);
});
