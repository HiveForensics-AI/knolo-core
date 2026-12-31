import assert from 'node:assert/strict';
import test from 'node:test';
import { compareWindows, shareCounts } from './compare.mjs';
import { makeSample } from './prepare.mjs';

const {
  pairs: [grows, exact],
  image,
} = await makeSample();
const expected = { narrowLimit: 1, narrowHits: 1, wideLimit: 4, wideHits: 2 };

test('the wider window adds one authorized hit in either file order', () => {
  assert.deepEqual(compareWindows(...grows, image), expected);
  assert.deepEqual(compareWindows(grows[1], grows[0], image), expected);
});

test('reaching the narrow limit can also be an exact fit', () => {
  assert.deepEqual(compareWindows(...exact, image), {
    ...expected,
    wideHits: 1,
  });
});

test('a different query or the same limit is not a wider replay', () => {
  assert.throws(
    () => compareWindows(grows[0], exact[1], image),
    /search plan differs/
  );
  assert.throws(
    () => compareWindows(grows[0], grows[0], image),
    /different hit limits/
  );
});

test('JSON object key order is immaterial to the plan', () => {
  const b = structuredClone(grows[1]);
  const { queryResult } = b.receipt;
  queryResult.plan = Object.fromEntries(
    Object.entries(queryResult.plan).reverse()
  );
  assert.deepEqual(compareWindows(grows[0], b, image), expected);
});

test('a mismatch in either receipt or the common image stops comparison', () => {
  const bad = structuredClone(grows[1]);
  bad.receipt.hitCount = 99;
  assert.throws(() => compareWindows(grows[0], bad, image));
  assert.throws(() => compareWindows(bad, grows[0], image));
  assert.throws(() => compareWindows(...grows, new Uint8Array(0)));
});

test('the tool shares a four-number snapshot and expired callbacks cannot read it', async () => {
  const counts = compareWindows(...grows, image);
  const controller = new AbortController();
  let tool;
  const host = {
    registerTool(spec, { signal }) {
      assert.equal(signal, controller.signal);
      tool = spec;
    },
  };
  await shareCounts(
    host,
    { ...counts, query: 'local only' },
    controller.signal
  );
  assert.equal(tool.name, 'knolo_search_windows');
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.deepEqual(await tool.execute({}), expected);
  (await tool.execute()).wideHits = 42;
  assert.deepEqual(await tool.execute(), expected);
  await assert.rejects(tool.execute({ query: 'new search' }), /no arguments/);
  controller.abort();
  await assert.rejects(tool.execute({}), { name: 'AbortError' });
});
