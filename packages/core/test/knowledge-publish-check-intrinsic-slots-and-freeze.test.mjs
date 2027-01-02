import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_PUBLISH_SECRET_RULES_V5,
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
  matchKnowledgePublishSecretsV5,
} from '../dist/index.js';

const CLEAN_IMAGE = createKnowledgeImageV5({
  actor: 'publish-check-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('hello clean world'),
      meta: { scope: 'docs', path: 'docs/hello.md' },
    },
  ],
  events: [],
}).bytes;

test('KNOWLEDGE_PUBLISH_SECRET_RULES_V5 and its rule entries are frozen at runtime', () => {
  assert.equal(Object.isFrozen(KNOWLEDGE_PUBLISH_SECRET_RULES_V5), true);
  assert.ok(KNOWLEDGE_PUBLISH_SECRET_RULES_V5.length > 0);
  for (const rule of KNOWLEDGE_PUBLISH_SECRET_RULES_V5) {
    assert.equal(Object.isFrozen(rule), true);
    assert.throws(() => {
      rule.pattern = /(?!)/;
    }, TypeError);
  }
  assert.throws(() => {
    KNOWLEDGE_PUBLISH_SECRET_RULES_V5.push({ id: 'x', pattern: /x/ });
  }, TypeError);
  assert.deepEqual(matchKnowledgePublishSecretsV5('AKIA1234567890ABCDEF'), [
    'aws-access-key',
  ]);
});

test('checkKnowledgePublishV5 reads intrinsic TypedArray slots and ignores overridden subclass getters', () => {
  const padded = new Uint8Array(CLEAN_IMAGE.byteLength + 16);
  padded.fill(0x41);
  padded.set(CLEAN_IMAGE, 8);

  class SpoofedSliceUint8Array extends Uint8Array {
    get buffer() {
      return new ArrayBuffer(0);
    }
    get byteOffset() {
      return 0;
    }
    get byteLength() {
      return 4;
    }
  }

  const spoofed = new SpoofedSliceUint8Array(
    padded.buffer,
    8,
    CLEAN_IMAGE.byteLength
  );
  const report = checkKnowledgePublishV5(spoofed, { license: 'MIT' });
  assert.equal(report.ok, true);
  assert.equal(report.bytes, CLEAN_IMAGE.byteLength);
  assert.equal(report.chunks, 1);

  class SpoofedDetachedBuffer extends ArrayBuffer {
    get detached() {
      return false;
    }
  }
  const ab = new SpoofedDetachedBuffer(CLEAN_IMAGE.byteLength);
  new Uint8Array(ab).set(CLEAN_IMAGE);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => checkKnowledgePublishV5(ab, { license: 'MIT' }),
    /detached/i
  );
});

test('checkKnowledgePublishV5 rejects non-plain exotic objects and throwing-Proxy options', () => {
  const dateOpt = new Date();
  dateOpt.license = 'MIT';
  assert.throws(
    () => checkKnowledgePublishV5(CLEAN_IMAGE, dateOpt),
    /options must be an object/i
  );

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { [Symbol.toStringTag]: 'Object', license: 'MIT' }
  );
  assert.throws(
    () => checkKnowledgePublishV5(CLEAN_IMAGE, strippedErr),
    /options must be an object/i
  );

  const throwingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('boom');
      },
    }
  );
  assert.throws(
    () => checkKnowledgePublishV5(CLEAN_IMAGE, throwingProxy),
    /options must be an object/i
  );
});
