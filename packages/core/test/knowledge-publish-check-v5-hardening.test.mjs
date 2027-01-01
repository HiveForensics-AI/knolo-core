import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

function buildCleanImage(scope = 'skills') {
  return createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'source: skills/guide/SKILL.md\nlocator: lines 1-1\n\nClean shareable guide.'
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

test('checkKnowledgePublishV5 rejects non-object options and non-boolean/non-string option types', () => {
  const clean = buildCleanImage();

  for (const badOptions of [null, [], 'Apache-2.0', 42]) {
    assert.throws(
      () => checkKnowledgePublishV5(clean.bytes, badOptions),
      /options must be an object/i
    );
  }
  assert.throws(
    () => checkKnowledgePublishV5(clean.bytes, { license: 123 }),
    /license option must be a string/i
  );
  for (const badBool of ['yes', 1, 0, null, {}]) {
    assert.throws(
      () =>
        checkKnowledgePublishV5(clean.bytes, {
          license: 'Apache-2.0',
          allowPrivate: badBool,
        }),
      /allowPrivate option must be a boolean/i
    );
    assert.throws(
      () =>
        checkKnowledgePublishV5(clean.bytes, {
          license: 'Apache-2.0',
          allowFindings: badBool,
        }),
      /allowFindings option must be a boolean/i
    );
  }

  // Valid own options continue to work cleanly.
  const ok = checkKnowledgePublishV5(clean.bytes, {
    license: 'Apache-2.0',
    allowPrivate: false,
    allowFindings: false,
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.overrides, []);
  assert.deepEqual(ok.confirmations, []);
});

test('checkKnowledgePublishV5 ignores prototype-inherited license, allowPrivate, and allowFindings options', () => {
  const privateImage = buildCleanImage('memory');
  const inheritedOptions = Object.create({
    license: 'Apache-2.0',
    allowPrivate: true,
    allowFindings: true,
  });

  const report = checkKnowledgePublishV5(privateImage.bytes, inheritedOptions);
  assert.equal(report.ok, false);
  assert.equal(report.license, null);
  assert.deepEqual(report.overrides, []);
  assert.deepEqual(report.confirmations, []);
  assert.equal(
    report.findings.some((finding) => finding.code === 'license'),
    true
  );
  assert.equal(
    report.findings.some((finding) => finding.code === 'private-scope'),
    true
  );

  // Explicit own allowPrivate: true still succeeds and records override + confirmation.
  const allowed = checkKnowledgePublishV5(privateImage.bytes, {
    license: 'Apache-2.0',
    allowPrivate: true,
  });
  assert.equal(allowed.ok, true);
  assert.deepEqual(allowed.overrides, ['allow-private']);
  assert.equal(allowed.confirmations.length, 1);
});
