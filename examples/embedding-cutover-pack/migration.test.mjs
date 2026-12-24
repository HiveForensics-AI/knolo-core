// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { assess } from './migration.mjs';
import { scenarios } from './scenarios.mjs';
for (const { name, manifest, gates, status } of scenarios()) {
  test(name, () => {
    const result = assess(manifest);
    assert.equal(result.status, status);
    const actual = [...new Set(result.blockers.map((b) => b.gate))].sort();
    assert.deepEqual(actual, [...gates].sort());
  });
}
