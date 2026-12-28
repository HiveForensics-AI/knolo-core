import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const geography = read('./geography.json');

export function classify({ year, geoid }) {
  if (year !== 2020 && year !== 2024) return { status: 'unsupported-year' };
  if (typeof geoid !== 'string' || !/^09[0-9]{3}$/.test(geoid)) return { status: 'invalid-id' };
  const name = geography[year].areas[geoid];
  if (name) return { status: 'match', name };
  const other = year === 2020 ? 2024 : 2020;
  return geography[other].areas[geoid]
    ? { status: 'wrong-vintage', foundIn: other }
    : { status: 'unknown' };
}

// Exact vintage membership comes from the tables, never from an empty search result.
export async function checkSearch(search) {
  assert.deepEqual(read('./sample.json').map(classify), read('./expected.json'));
  for (const [year, count] of [[2020, 8], [2024, 9]]) {
    const entries = Object.entries(geography[year].areas);
    assert.equal(entries.length, count);
    for (const [geoid, name] of entries) {
      const other = year === 2020 ? 2024 : 2020;
      assert.deepEqual(classify({ year: other, geoid }), { status: 'wrong-vintage', foundIn: year });
      const result = await search(`ct${geoid}`);
      const excerpt = result.hits[0]?.excerpt ?? '';
      assert.ok(excerpt.includes(`${name} | GEOID ${geoid}`), geoid);
      assert.ok(excerpt.includes(String(year)), geoid);
    }
  }
  const result = await search('Why does a Connecticut county join lose every row?');
  assert.match(result.hits[0].excerpt, /zero overlap/);
  const id = result.receipts[0].receiptId;
  assert.match(id, /^qr_[a-f0-9]{24}$/);
  return id;
}
