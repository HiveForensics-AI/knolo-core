import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emitCegSourceYaml,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('emitCegSourceYaml quotes keys with colons or leading dashes so parseCegSource round-trips', () => {
  const source = {
    format: 'ceg-source-1',
    concepts: {
      'urn:policy:1': { label: 'Policy URN' },
      '-flag': { label: 'Leading Dash' },
      'docs/policy-v1.0': { label: 'Plain Key' },
    },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };

  const yaml = emitCegSourceYaml(source);
  assert.match(yaml, /"urn:policy:1":/);
  assert.match(yaml, /"-flag":/);
  assert.match(yaml, /  docs\/policy-v1\.0:/);

  const parsed = parseCegSource(yaml);
  assert.equal(parsed.ok, true);
  assert.deepEqual(Object.keys(parsed.source.concepts).sort(), [
    '-flag',
    'docs/policy-v1.0',
    'urn:policy:1',
  ]);
  assert.equal(parsed.source.concepts['urn:policy:1'].label, 'Policy URN');
  assert.equal(parsed.source.concepts['-flag'].label, 'Leading Dash');
});
