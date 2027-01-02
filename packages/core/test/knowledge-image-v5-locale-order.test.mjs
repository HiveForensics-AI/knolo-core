import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';

// Routes argument-less localeCompare() through an explicit collator, so the
// test does not depend on the machine's locale.
function withHostCollation(locale, fn) {
  const original = String.prototype.localeCompare;
  const collator = new Intl.Collator(locale);
  String.prototype.localeCompare = function (that, locales, options) {
    if (locales !== undefined || options !== undefined) {
      return original.call(this, that, locales, options);
    }
    return collator.compare(String(this), String(that));
  };
  try {
    return fn();
  } finally {
    String.prototype.localeCompare = original;
  }
}

// da-DK collation sorts 'aa' after 'z', so it reorders hex digests.
const skip =
  new Intl.Collator('da-DK').compare('aa', 'ab') > 0
    ? false
    : 'this Node build has no da-DK collation';

const byCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const objects = Array.from({ length: 200 }, (_, index) => ({
  kind: 'chunk',
  bytes: new TextEncoder().encode(`document number ${index}`),
  meta: {},
}));

test(
  'a V5 image has the same roots under every host collation',
  { skip },
  () => {
    const [english, danish] = ['en-US', 'da-DK'].map((locale) =>
      withHostCollation(locale, () => createKnowledgeImageV5({ objects }))
    );

    for (const ids of [
      danish.objects.map((object) => object.id),
      danish.events.map((event) => event.id),
    ]) {
      assert.deepEqual(ids, [...ids].sort(byCodeUnits));
    }
    assert.equal(danish.stateRoot, english.stateRoot);
    assert.equal(danish.commitDigest, english.commitDigest);
  }
);
