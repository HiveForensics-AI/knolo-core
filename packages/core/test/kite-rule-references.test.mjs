import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseKiteRules } from '../dist/kite/index.js';

const vectors = JSON.parse(
  readFileSync(
    new URL(
      '../../../conformance/kite/v1/rule-references.json',
      import.meta.url
    ),
    'utf8'
  )
);

for (const { name, replace, valid } of vectors.cases) {
  test(`KITE rule references: ${name}`, () => {
    const contract = { obligations: vectors.obligations.map((id) => ({ id })) };
    const parse = () =>
      parseKiteRules({ ...vectors.rules, ...replace }, contract);
    if (valid) assert.doesNotThrow(parse);
    else assert.throws(parse, { code: 'KITE_RULES_INVALID' });
  });
}
