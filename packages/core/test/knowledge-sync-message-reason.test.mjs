import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncResponseV5Async,
} from '../dist/index.js';

const image = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
});
const summary = createKnowledgeSyncSummaryV1(image);
const shared = {
  version: 1,
  summary,
  algorithm: 'test',
  issuedAt: 100,
  expiresAt: 300,
};
const draft = {
  ...shared,
  kind: 'sync-request',
  sender: 'local',
  wantObjectIds: [],
  wantEventIds: [],
  nonce: new Uint8Array([1]),
};
const signature = new Uint8Array([1]);
const request = { ...createKnowledgeSyncRequestV1(draft), signature };
const answer = {
  ...shared,
  kind: 'sync-response',
  request,
  responder: 'peer',
  relation: 'equal',
  objectIds: [],
  eventIds: [],
};
const response = { ...createKnowledgeSyncResponseV1(answer), signature };
const options = {
  now: 150,
  resolveKey: () => new Uint8Array([1]),
  verifySignature: () => true,
};

const TEXT = 'must be a string that is not blank.';
const TIME = 'must be a whole number from 0 to 9007199254740991.';
const DIGEST = 'must be "sha256-" and 64 lowercase hex digits.';
const NONCE = 'nonce must be a Uint8Array with 1 to 64 bytes.';
const SUMMARY = 'It must come from createKnowledgeSyncSummaryV1().';
const id = (digit) => `sha256-${digit.repeat(64)}`;

test('a refused sync request names the field that is wrong', () => {
  const malformed = 'Malformed V5 sync request.';
  const list = 'Invalid V5 sync digest list.';
  const cases = [
    [{ version: undefined }, `${malformed} version must be 1.`],
    [{ kind: 'request' }, `${malformed} kind must be "sync-request".`],
    [{ sender: ' ' }, `${malformed} sender ${TEXT}`],
    [{ algorithm: undefined }, `${malformed} algorithm ${TEXT}`],
    [{ keyId: 7 }, `${malformed} keyId ${TEXT}`],
    [{ nonce: 'abc' }, `${malformed} ${NONCE}`],
    [{ nonce: new Uint8Array(65) }, `${malformed} ${NONCE}`],
    [{ signature: 'ab' }, `${malformed} signature must be a Uint8Array.`],
    [{ wantObjectIds: undefined }, `${list} wantObjectIds must be an array.`],
    [{ wantEventIds: ['x'] }, `${list} wantEventIds[0] ${DIGEST}`],
    [
      { wantObjectIds: [id('b'), id('a')] },
      `${list} wantObjectIds must be sorted: entry 1 must come before entry 0.`,
    ],
    [
      { wantObjectIds: [id('a'), id('a')] },
      `${list} wantObjectIds[1] is the same as the one before it.`,
    ],
    [{ keyringRoot: 'x' }, `Invalid V5 sync digest. keyringRoot ${DIGEST}`],
    [{ summary: image }, `Malformed V5 sync summary. ${SUMMARY}`],
    [
      { summary: { ...summary, sequence: 9 } },
      'Malformed V5 sync summary. Its summaryRoot does not fit the other fields.',
    ],
  ];
  for (const [change, message] of cases) {
    const create = () => createKnowledgeSyncRequestV1({ ...draft, ...change });
    assert.throws(create, { message });
  }
  let read = 0;
  const other = { toString: () => String(++read) };
  assert.throws(
    () => createKnowledgeSyncRequestV1({ ...draft, keyringRoot: other }),
    { message: `Invalid V5 sync digest. keyringRoot ${DIGEST}` }
  );
  assert.equal(read, 0);
  assert.throws(
    () => verifyKnowledgeSyncRequestV5({ ...request, requestId: 'x' }, options),
    { message: `Invalid V5 sync digest. requestId ${DIGEST}` }
  );
  assert.throws(() => verifyKnowledgeSyncRequestV5(null, options), {
    message: `${malformed} It must be a plain object.`,
  });
  const unsigned = { ...request, signature: new Uint8Array() };
  assert.throws(() => verifyKnowledgeSyncRequestV5(unsigned, options), {
    message: `${malformed} signature must be a Uint8Array that is not empty.`,
  });
});

test('a refused sync response names the field that is wrong', async () => {
  const malformed = 'Malformed V5 sync response.';
  const cases = [
    [{ kind: 'sync-request' }, `${malformed} kind must be "sync-response".`],
    [{ responder: undefined }, `${malformed} responder ${TEXT}`],
    [
      { relation: 'ahead' },
      `${malformed} relation must be one of equal, local-ahead, remote-ahead, diverged.`,
    ],
    [{ requestRoot: undefined }, `${malformed} requestRoot ${DIGEST}`],
    [{ requestRoot: 'x' }, `Invalid V5 sync digest. requestRoot ${DIGEST}`],
    [
      { objectIds: null },
      'Invalid V5 sync digest list. objectIds must be an array.',
    ],
  ];
  const verify = (changed) =>
    verifyKnowledgeSyncResponseV5Async(request, changed, options);
  await verify(response);
  for (const [change, message] of cases) {
    await assert.rejects(verify({ ...response, ...change }), { message });
  }
});

test('a time that is not a whole number is not called expired', () => {
  const window = 'Invalid V5 sync message window.';
  const outside = 'V5 sync message is outside its validity window.';
  const times = [
    [{ issuedAt: '2026-12-25T00:00:00Z' }, `issuedAt ${TIME}`],
    [{ expiresAt: 300.5 }, `expiresAt ${TIME}`],
    [{ issuedAt: 300 }, 'expiresAt must be later than issuedAt.'],
  ];
  for (const [change, reason] of times) {
    const create = () => createKnowledgeSyncRequestV1({ ...draft, ...change });
    assert.throws(create, { message: `${window} ${reason}` });
  }
  const verify = (now) =>
    verifyKnowledgeSyncRequestV5(request, { ...options, now });
  verify(150);
  // Seconds with a fraction, as in Date.now() / 1000.
  assert.throws(() => verify(150.5), { message: `${outside} now ${TIME}` });
  assert.throws(() => verify(300), {
    message: `${outside} It was issued at 100 and expires at 300, and now is 300.`,
  });
});
