import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  codeImageBuild,
  codeImageExpand,
  codeImageQuery,
  codeImageStatus,
  codeImageStructure,
} from '../dist/index.js';

test('code image tools validate input shapes, string arguments, and byte range offsets while keeping start=0 valid', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-code-tools-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    path.join(dir, 'sample.ts'),
    'export function greet(name: string): string {\n  return `hi ${name}`;\n}\n',
    'utf8'
  );

  const built = await codeImageBuild(dir);
  assert.equal(built.ok, true);

  const badRoot = await codeImageStatus(123);
  assert.equal(badRoot.ok, false);
  assert.equal(badRoot.error, 'CODE_QUERY');

  const badQueryInput = await codeImageQuery(null);
  assert.equal(badQueryInput.ok, false);
  assert.equal(badQueryInput.error, 'CODE_QUERY');

  const badQueryType = await codeImageQuery({ root: dir, query: 42 });
  assert.equal(badQueryType.ok, false);
  assert.equal(badQueryType.error, 'CODE_QUERY');

  const badPathType = await codeImageQuery({
    root: dir,
    query: 'greet',
    path: 99,
  });
  assert.equal(badPathType.ok, false);
  assert.equal(badPathType.error, 'CODE_QUERY');

  const badStructureArg = await codeImageStructure(123, dir);
  assert.equal(badStructureArg.ok, false);
  assert.equal(badStructureArg.error, 'CODE_QUERY');

  const badExpandInput = await codeImageExpand(null);
  assert.equal(badExpandInput.ok, false);
  assert.equal(badExpandInput.error, 'CODE_QUERY');

  const queried = await codeImageQuery({ root: dir, query: 'greet' });
  assert.equal(queried.ok, true);
  assert.ok(queried.chunks.length > 0);
  const chunkId = queried.chunks[0].id;

  const negZeroStart = await codeImageExpand({
    root: dir,
    chunkId,
    start: -0,
    end: 6,
  });
  assert.equal(negZeroStart.ok, false);
  assert.equal(negZeroStart.error, 'CODE_RANGE');

  const validZeroStart = await codeImageExpand({
    root: dir,
    chunkId,
    start: 0,
    end: 6,
  });
  assert.equal(validZeroStart.ok, true);
  assert.equal(validZeroStart.chunks[0].byteStart, 0);
  assert.equal(validZeroStart.chunks[0].byteEnd, 6);

  // JSON cache keys serialize -0 as 0 and non-finite numbers as null.
  // A valid cached slice or full chunk must not mask invalid offsets.
  const full = await codeImageExpand({ root: dir, chunkId });
  assert.equal(full.ok, true);
  const empty = await codeImageExpand({ root: dir, chunkId, end: 0 });
  assert.equal(empty.ok, true);
  for (const range of [
    { start: -0, end: 6 },
    { end: -0 },
    { start: NaN },
    { end: NaN },
    { start: Infinity },
    { end: -Infinity },
  ]) {
    const result = await codeImageExpand({ root: dir, chunkId, ...range });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'CODE_RANGE');
  }
});
