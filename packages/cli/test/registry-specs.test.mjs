import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePackName, parsePackSpec } from '../bin/registry/specs.mjs';

test('parsePackSpec accepts safe versions/tags and rejects traversal, query/fragment, and control chars', () => {
  assert.equal(parsePackSpec('acme/guide').version, 'latest');
  assert.equal(
    parsePackSpec('acme/guide@1.2.3-rc.1+build.4').version,
    '1.2.3-rc.1+build.4'
  );
  assert.equal(parsePackSpec('acme/guide@latest').version, 'latest');
  assert.equal(parsePackName('acme/guide').name, 'acme/guide');

  for (const bad of [
    'acme/guide@../../etc/passwd',
    'acme/guide@1.0.0/extra',
    'acme/guide@1.0.0\\extra',
    'acme/guide@1.0.0?admin=1',
    'acme/guide@1.0.0#frag',
    'acme/guide@1.0.0\r\nX-Test: 1',
    'acme/guide@1.0..2',
    'acme/guide@..',
    'acme/guide@.',
    'acme/guide@1 2',
    `acme/guide@${'a'.repeat(129)}`,
  ]) {
    assert.throws(() => parsePackSpec(bad), /Invalid pack spec/);
  }
});
