import assert from 'node:assert/strict';
import test from 'node:test';
import { renderPackInfo } from '../bin/registry/commands.mjs';

test('renderPackInfo keeps every field on a single line and handles missing name', () => {
  const output = renderPackInfo({
    publisher: 'acme',
    slug: 'returns',
    description: 'Line one\r\nvisibility  private\textra\u2028tail',
    pack: {
      format: 'V5',
      version: '1.2.3',
      license: 'Apache-2.0\nMIT',
      namespaces: ['ops\nadmin', 'faq'],
      topics: ['refunds\r\npolicy', 'support\tsla'],
    },
    latest: {
      version: '1.2.3',
      sha256: 'a'.repeat(64),
      url: 'https://hub.example/packs/returns.knolo',
    },
  });

  const lines = output.split('\n');
  assert.equal(lines.length, 17);
  assert.equal(lines[0], 'name        acme/returns');
  assert.equal(
    lines[1],
    'description Line one visibility  private extra tail'
  );
  assert.equal(lines[6], 'license     Apache-2.0 MIT');
  assert.equal(lines[10], 'namespaces  ops admin, faq');
  assert.equal(lines[13], 'topics      refunds policy, support sla');
  assert.equal(lines[16], 'url         https://hub.example/packs/returns.knolo');
});

test('renderPackInfo prefers body.name, falls back to pack.name, and avoids literal undefined', () => {
  const fromPack = renderPackInfo({ pack: { name: 'acme/from-pack' } });
  assert.equal(fromPack.split('\n')[0], 'name        acme/from-pack');

  const empty = renderPackInfo({});
  assert.equal(empty.split('\n')[0], 'name        ');
  assert.doesNotMatch(empty, /undefined/);
});
