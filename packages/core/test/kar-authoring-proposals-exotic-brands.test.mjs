import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyProducerDecisions,
  emptySource,
  interpretRun,
} from '../dist/experimental/kar/authoring/proposals.js';

function makeRun() {
  return {
    format: 'ceg-producer-run-1',
    producer: { id: 'p1', version: '1' },
    fragment: emptySource(),
    diagnostics: [],
    observations: [],
    proposals: [],
    provenance: {
      producerId: 'p1',
      producerVersion: '1',
      configRoot: 'sha256-' + 'a'.repeat(64),
      inputRoot: 'sha256-' + 'b'.repeat(64),
    },
  };
}

test('interpretRun and applyProducerDecisions reject exotic built-ins', () => {
  const run = makeRun();
  assert.ok(interpretRun(run));

  const exoticRun = Object.assign(new Date(), run);
  Object.setPrototypeOf(exoticRun, Object.prototype);
  assert.equal(interpretRun(exoticRun), null);

  const exoticDecisions = Object.assign(new Map(), {
    format: 'ceg-decisions-1',
    decisions: [],
  });
  Object.setPrototypeOf(exoticDecisions, Object.prototype);
  const res = applyProducerDecisions(run, exoticDecisions);
  assert.equal(res.ok, false);
});
