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
});

test('expand rejects NaN, Infinity, and -0 offsets even after a valid expand is cached', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-code-expand-cache-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    path.join(dir, 'sample.ts'),
    'export function greet(name: string): string {\n  return `hi ${name}`;\n}\n',
    'utf8'
  );
  assert.equal((await codeImageBuild(dir)).ok, true);
  const queried = await codeImageQuery({ root: dir, query: 'greet' });
  assert.equal(queried.ok, true);
  const chunkId = queried.chunks[0].id;

  // Prime the cache with the exact results the invalid offsets used to
  // collide with: no range (NaN/Infinity encode as null) and start 0 (-0).
  assert.equal((await codeImageExpand({ root: dir, chunkId })).ok, true);
  assert.equal(
    (await codeImageExpand({ root: dir, chunkId, start: 0 })).ok,
    true
  );

  for (const input of [
    { start: Number.NaN },
    { end: Number.POSITIVE_INFINITY },
    { start: -0 },
  ]) {
    const result = await codeImageExpand({ root: dir, chunkId, ...input });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'CODE_RANGE');
  }
});
