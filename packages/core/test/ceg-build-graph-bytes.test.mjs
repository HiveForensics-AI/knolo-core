import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  createCegSource,
  validateCegBuild,
} from '../dist/experimental/kar/authoring/index.js';

const image = createKnowledgeImageV5({
  actor: 'graph-bytes',
  sequence: 1,
  objects: ['One rule.', 'Another rule.'].map((text, index) => ({
    kind: 'chunk',
    bytes: Buffer.from(text),
    meta: { source: `${index}.md` },
  })),
}).bytes;
const compile = (requirement) =>
  compileCegSource({
    image,
    source: createCegSource()
      .concept('rule')
      .evidence('clause', { source: '0.md' })
      .bind('rule', { evidence: 'clause', requirements: [requirement] })
      .build().source,
  });

test('validateCegBuild compares graphBytes with the build record', () => {
  const compiled = compile('rule-text');
  const other = compile('other-text');
  assert.ok(compiled.ok && other.ok);
  const check = (graphBytes) =>
    validateCegBuild({
      image,
      graph: compiled.sidecar,
      build: compiled.buildInfo,
      graphBytes,
    });
  const bytes = Buffer.from(compiled.bytes);
  const pretty = JSON.stringify(compiled.sidecar, null, 2);
  for (const good of [
    undefined,
    bytes,
    new Uint8Array(bytes),
    Buffer.from(pretty),
  ])
    assert.equal(check(good).ok, true);

  const wrongGraph = 'Graph bytes do not hold the graph of the build record.';
  const wrongType = 'graphBytes must be a non-detached Uint8Array.';
  for (const [bad, message] of [
    [Buffer.from(other.bytes), wrongGraph],
    [bytes.subarray(0, -10), wrongGraph],
    [Buffer.from('{}'), wrongGraph],
    [Buffer.from([0xff, 0xfe]), wrongGraph],
    [new Uint8Array(), wrongGraph],
    [compiled.bytes, wrongType],
    [null, wrongType],
  ]) {
    assert.deepEqual(check(bad), {
      ok: false,
      diagnostics: [
        {
          severity: 'error',
          code: 'CEG_IMAGE_MISMATCH',
          path: 'graphBytes',
          message,
        },
      ],
    });
  }
});
