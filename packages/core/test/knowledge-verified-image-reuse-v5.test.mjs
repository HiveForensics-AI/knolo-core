import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const policy = { version: 1, default: 'allow', rules: [] };

function imageWith(...texts) {
  return createKnowledgeImageV5({
    actor: 'reuse-test',
    sequence: 1,
    policy,
    objects: texts.map((text, i) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { source: `doc-${i}` },
    })),
  });
}

test('an unchanged image is parsed once for many reads', () => {
  const url = new URL('../dist/index.js', import.meta.url).href;
  // Every CBOR string that a mount reads goes through a TextDecoder, so count
  // that. The wrap needs a child process: this one keeps its built-ins.
  const script = `
    const {
      createKnowledgeImageV5,
      evaluateKnowledgeQueryPolicyV5,
      queryKnowledgeImageV5,
      verifyKnowledgeQueryResultV5,
    } = await import(${JSON.stringify(url)});
    const policy = ${JSON.stringify(policy)};
    ${imageWith}
    const image = imageWith('refund notice', 'annual leave');
    const expression = 'FROM chunk WHERE meta.source = "doc-1"';
    const first = queryKnowledgeImageV5(image, expression);

    const { decode } = TextDecoder.prototype;
    let calls = 0;
    TextDecoder.prototype.decode = function (...args) {
      calls += 1;
      return Reflect.apply(decode, this, args);
    };
    const second = queryKnowledgeImageV5(image, expression);
    verifyKnowledgeQueryResultV5(image, second);
    const { decision } = evaluateKnowledgeQueryPolicyV5(
      image,
      second,
      policy,
      'reader'
    );
    console.log(JSON.stringify({ first, second, decision, calls }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { first, second, decision, calls } = JSON.parse(child.stdout);
  assert.equal(first.hits.length, 1);
  assert.deepEqual(second, first);
  assert.equal(decision, 'allow');
  assert.equal(calls, 0);
});

test('a byte that changes between two reads is still found', () => {
  // A Buffer view: Buffer.slice() shares storage with the caller.
  const source = imageWith('refund notice', 'annual leave');
  const image = { ...source, bytes: Buffer.from(source.bytes) };
  const expression = 'FROM chunk SEARCH "refund"';
  const expected = queryKnowledgeImageV5(image, expression);
  const last = image.bytes.length - 1;
  for (const at of [0, 300, last - 3, last]) {
    const original = image.bytes[at];
    image.bytes[at] ^= 1;
    assert.throws(() => queryKnowledgeImageV5(image, expression));
    assert.throws(() => verifyKnowledgeQueryResultV5(image, expected));
    image.bytes[at] = original;
    assert.deepEqual(queryKnowledgeImageV5(image, expression), expected);
  }
  image.bytes = image.bytes.subarray(0, last);
  assert.throws(() => queryKnowledgeImageV5(image, expression));
});

test('a read uses the current bytes, not changed objects or an earlier image', () => {
  const image = imageWith('refund notice', 'annual leave');
  const other = imageWith('refund policy', 'refund form', 'travel');
  const expression = 'FROM chunk SEARCH "refund"';
  const expected = queryKnowledgeImageV5(image, expression);

  image.objects[0].kind = 'claims';
  image.objects[1].bytes.fill(0x20);
  image.objects.reverse();
  image.stateRoot = other.stateRoot;
  assert.deepEqual(queryKnowledgeImageV5(image, expression), expected);

  image.bytes = other.bytes;
  assert.deepEqual(
    queryKnowledgeImageV5(image, expression),
    queryKnowledgeImageV5(other.bytes, expression)
  );
});

test('changing a result does not change the next one', () => {
  const image = imageWith('refund notice', 'annual leave');
  const expression =
    'FROM chunk JOIN chunk ON meta.source = meta.source SEARCH "refund"';
  const expected = structuredClone(queryKnowledgeImageV5(image, expression));
  const result = queryKnowledgeImageV5(image, expression);
  result.hits[0].objectId = 'changed';
  result.hits[0].joinedObjectIds.length = 0;
  result.hits.length = 0;
  assert.deepEqual(queryKnowledgeImageV5(image, expression), expected);
});

test('a query index is still checked against the image in every query', () => {
  const image = imageWith('refund notice', 'annual leave');
  const expression = 'FROM chunk WHERE meta.source = "doc-0"';
  const index = createKnowledgeQueryIndexV5(image);
  const expected = queryKnowledgeImageV5(image, expression);
  assert.deepEqual(queryKnowledgeImageV5(image, expression, index), expected);
  index.objectIds.pop();
  assert.throws(
    () => queryKnowledgeImageV5(image, expression, index),
    /query index/
  );
});

test('image bytes that are not a byte buffer are still rejected', () => {
  const image = imageWith('refund notice', 'annual leave');
  const expression = 'FROM chunk SEARCH "refund"';
  const expected = queryKnowledgeImageV5(image, expression);
  const detached = image.bytes.slice();
  structuredClone(detached, { transfer: [detached.buffer] });
  for (const bytes of [
    [...image.bytes],
    Uint16Array.from(image.bytes),
    detached,
    image.bytes.length,
  ]) {
    const changed = { ...image, bytes };
    const message = /Expected V5 image bytes as Uint8Array or ArrayBuffer/;
    assert.throws(() => queryKnowledgeImageV5(changed, expression), message);
    assert.throws(
      () => verifyKnowledgeQueryResultV5(changed, expected),
      message
    );
  }
});
