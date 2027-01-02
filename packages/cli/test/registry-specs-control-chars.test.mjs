import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePackName, parsePackSpec } from '../bin/registry/specs.mjs';

test('parsePackSpec rejects leading/trailing control characters and NUL bytes while preserving valid specs', () => {
  for (const bad of ['knolo/docs\0', 'knolo/docs\n', '\tknolo/docs', 'knolo/docs@1.0.0\r']) {
    assert.throws(() => parsePackSpec(bad), /Invalid pack spec/);
  }
  assert.deepEqual(parsePackSpec('knolo/docs@1.2.3'), {
    publisher: 'knolo',
    slug: 'docs',
    version: '1.2.3',
    name: 'knolo/docs',
  });
  assert.deepEqual(parsePackName('knolo/docs'), {
    publisher: 'knolo',
    slug: 'docs',
    version: 'latest',
    name: 'knolo/docs',
  });
});
