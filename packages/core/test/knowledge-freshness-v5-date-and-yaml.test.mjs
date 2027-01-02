import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractFreshnessMetadataFromText,
  parseIsoCalendarDate,
} from '../dist/knowledge_freshness_v5.js';

test('parseIsoCalendarDate preserves years 0000-0099 without remapping to 1900-1999', () => {
  const d0 = parseIsoCalendarDate('0000-01-01');
  const d0Leap = parseIsoCalendarDate('0000-02-29');
  const d26 = parseIsoCalendarDate('0026-06-15');
  const d99 = parseIsoCalendarDate('0099-12-31');
  const d1900 = parseIsoCalendarDate('1900-01-01');

  assert.equal(typeof d0, 'number');
  assert.equal(typeof d0Leap, 'number');
  assert.equal(typeof d26, 'number');
  assert.equal(typeof d99, 'number');
  assert.ok(d0 < d0Leap && d0Leap < d26 && d26 < d99 && d99 < d1900);
  assert.equal(d0Leap - d0, 59);

  // Non-leap years in 0000-0099 and impossible dates remain rejected.
  assert.equal(parseIsoCalendarDate('0000-02-30'), null);
  assert.equal(parseIsoCalendarDate('0001-02-29'), null);
  assert.equal(parseIsoCalendarDate('0026-02-29'), null);
});

test('extractFreshnessMetadataFromText accepts quoted YAML frontmatter values followed by inline comments', () => {
  const md = [
    '---',
    'review_by: "2026-12-20" # audited by secops',
    "owner: 'secops' # primary team",
    '---',
    '# Policy',
    'Rotate keys every 30 days.',
  ].join('\n');

  const meta = extractFreshnessMetadataFromText(md);
  assert.equal(meta.reviewBy, '2026-12-20');
  assert.equal(meta.owner, 'secops');

  const escapedMd = [
    '---',
    'owner: "sec \\"core\\" ops" # with escaped quotes',
    "source: 'team ''alpha'' doc' # with doubled single quotes",
    '---',
    '# Policy',
  ].join('\n');
  const escapedMeta = extractFreshnessMetadataFromText(escapedMd);
  assert.equal(escapedMeta.owner, 'sec \\"core\\" ops');
  assert.equal(escapedMeta.source, "team ''alpha'' doc");
});
