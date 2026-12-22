import assert from 'node:assert/strict';
import test from 'node:test';
import { validateReflexOutputV1 } from '../dist/index.js';

test('schema validation ignores inherited properties (#1374)', () => {
  const inheritedConst = Object.create({ const: 'x' });
  assert.equal(
    validateReflexOutputV1('y', { schema: inheritedConst }).valid,
    true
  );

  const inheritedRequired = Object.create({ answer: 'ok' });
  assert.equal(
    validateReflexOutputV1(inheritedRequired, {
      schema: { type: 'object', required: ['answer'] },
    }).valid,
    false
  );

  const inheritedProps = Object.create({ name: 5 });
  assert.equal(
    validateReflexOutputV1(inheritedProps, {
      schema: {
        type: 'object',
        properties: { name: { type: 'string' } },
      },
    }).valid,
    true
  );
});
