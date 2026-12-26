import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

function buildScopedImage(scope) {
  return createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'source: skills/guide/SKILL.md\nlocator: lines 1-1\n\nClean content.'
        ),
        meta: {
          scope,
          path: 'skills/guide/SKILL.md',
          locator: 'lines 1-1',
        },
      },
    ],
  });
}

test('checkKnowledgePublishV5 catches uppercase, whitespace-padded, and control-separated private scopes', () => {
  const variants = [
    ['Memory', 'memory'],
    ['MEMORY', 'memory'],
    ['  memory  ', 'memory'],
    ['mem\u0000ory', 'memory'],
    ['Transcripts', 'transcripts'],
    ['\tTRANSCRIPTS\n', 'transcripts'],
    ['trans\u000ccripts', 'transcripts'],
  ];

  for (const [rawScope, canonical] of variants) {
    const image = buildScopedImage(rawScope);
    const blocked = checkKnowledgePublishV5(image.bytes, {
      license: 'Apache-2.0',
    });
    assert.equal(
      blocked.ok,
      false,
      `expected scope ${JSON.stringify(rawScope)} to block publish`
    );
    assert.equal(
      blocked.findings.some(
        (f) =>
          f.code === 'private-scope' &&
          f.scope === canonical &&
          f.detail === `private scope ${canonical}`
      ),
      true,
      `expected canonical private-scope finding for ${JSON.stringify(rawScope)}`
    );

    const allowed = checkKnowledgePublishV5(image.bytes, {
      license: 'Apache-2.0',
      allowPrivate: true,
    });
    assert.equal(
      allowed.ok,
      true,
      `expected allowPrivate: true to accept ${JSON.stringify(rawScope)}`
    );
    assert.equal(
      allowed.confirmations.some((line) => line.includes(canonical)),
      true
    );
  }
});

test('checkKnowledgePublishV5 does not flag non-private scopes with mixed case or whitespace', () => {
  const report = checkKnowledgePublishV5(buildScopedImage('Skills').bytes, {
    license: 'Apache-2.0',
  });
  assert.equal(report.ok, true);
  assert.equal(
    report.findings.some((f) => f.code === 'private-scope'),
    false
  );
});
