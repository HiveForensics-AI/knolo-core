import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareKnowledgeSyncImagesV5,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  planKnowledgeSyncMergeV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

function referenceCompareUtf8(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function zeroAllocCompareUtf8(left, right) {
  if (left === right) return 0;
  let i = 0;
  let j = 0;
  const leftLen = left.length;
  const rightLen = right.length;
  while (i < leftLen && j < rightLen) {
    let lc = left.charCodeAt(i);
    let rc = right.charCodeAt(j);
    if (lc === rc && (lc < 0xd800 || lc > 0xdfff)) {
      i++;
      j++;
      continue;
    }
    if (lc >= 0xd800 && lc <= 0xdfff) {
      if (lc <= 0xdbff && i + 1 < leftLen) {
        const low = left.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          lc = ((lc - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
          i += 2;
        } else {
          lc = 0xfffd;
          i++;
        }
      } else {
        lc = 0xfffd;
        i++;
      }
    } else {
      i++;
    }
    if (rc >= 0xd800 && rc <= 0xdfff) {
      if (rc <= 0xdbff && j + 1 < rightLen) {
        const low = right.charCodeAt(j + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          rc = ((rc - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
          j += 2;
        } else {
          rc = 0xfffd;
          j++;
        }
      } else {
        rc = 0xfffd;
        j++;
      }
    } else {
      j++;
    }
    if (lc !== rc) return lc < rc ? -1 : 1;
  }
  return i < leftLen ? 1 : j < rightLen ? -1 : 0;
}

test('zero-allocation UTF-8 comparator matches TextEncoder byte order on all pairs including unpaired surrogates', () => {
  const samples = [
    '',
    'a',
    'ab',
    'sha256-' + '0'.repeat(64),
    'sha256-' + '9'.repeat(64),
    'sha256-' + 'a'.repeat(64),
    'sha256-' + 'f'.repeat(64),
    '\u007f',
    '\u0080',
    'caf\u00e9',
    '\u07ff',
    '\u0800',
    '\u20ac',
    '\u4e2d',
    '\ud7ff',
    '\ue000',
    '\uff00',
    '\ufffd',
    '\uffff',
    '\u{10000}',
    '\u{1f600}',
    '\u{10ffff}',
    '\ud800',
    '\udbff',
    '\udc00',
    '\udfff',
    '\ud800a',
    '\udc00b',
    '\ud800\ud800',
    '\ud800\u{1f600}',
    '\udc00\ud800',
    '\ufffd\u{1f600}',
  ];

  for (const left of samples) {
    for (const right of samples) {
      const expected = Math.sign(referenceCompareUtf8(left, right));
      const actual = Math.sign(zeroAllocCompareUtf8(left, right));
      assert.equal(
        actual,
        expected,
        `Mismatch for ${JSON.stringify(left)} vs ${JSON.stringify(right)}: expected ${expected}, got ${actual}`,
      );
    }
  }
});

test('planKnowledgeSyncMergeV5 sorts conflict keys in exact UTF-8 byte order across ASCII, BMP, and astral code points', () => {
  const digestA = 'sha256-' + '1'.repeat(64);
  const digestB = 'sha256-' + '2'.repeat(64);

  // Includes keys where UTF-16 order differs from UTF-8 order:
  // U+1F600 (\uD83D\uDE00) < U+FF00 in UTF-16 (0xD83D < 0xFF00),
  // but in UTF-8 U+FF00 (EF BC 80) < U+1F600 (F0 9F 98 80).
  const viewKeys = [
    'sha256-' + '0'.repeat(64),
    'sha256-' + '9'.repeat(64),
    'sha256-' + 'a'.repeat(64),
    'sha256-' + 'f'.repeat(64),
    'ascii',
    'ascii-2',
    'caf\u00e9', // U+00E9 (2-byte UTF-8)
    '\u20ac', // U+20AC (3-byte UTF-8)
    '\u4e2d', // U+4E2D (3-byte UTF-8)
    '\ue000', // U+E000 (just above surrogate range)
    '\uff00', // U+FF00 (BMP > surrogate high)
    '\ufffd', // U+FFFD (replacement char)
    '\uffff', // U+FFFF (max BMP)
    '\u{10000}', // U+10000 (min astral)
    '\u{1f600}', // U+1F600 (astral emoji)
    '\u{10ffff}', // U+10FFFF (max Unicode scalar)
  ];

  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: encoder.encode('base'), meta: {} }],
  });

  const localViews = {};
  const remoteViews = {};
  for (const key of viewKeys) {
    localViews[key] = digestA;
    remoteViews[key] = digestB;
  }

  const local = createKnowledgeImageV5({
    baseImage: base,
    actor: 'local',
    objects: [{ kind: 'chunk', bytes: encoder.encode('local'), meta: {} }],
    views: localViews,
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: encoder.encode('remote'), meta: {} }],
    views: remoteViews,
  });

  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  const actualKeys = plan.conflicts.filter((c) => c.kind === 'view').map((c) => c.key);
  const expectedKeys = [...viewKeys].sort(referenceCompareUtf8);

  assert.deepEqual(actualKeys, expectedKeys);
  assert.ok(
    actualKeys.indexOf('\uff00') < actualKeys.indexOf('\u{1f600}'),
    'U+FF00 must sort before U+1F600 in UTF-8 byte order',
  );
  assert.ok(
    actualKeys.indexOf('\uffff') < actualKeys.indexOf('\u{10000}'),
    'U+FFFF must sort before U+10000 in UTF-8 byte order',
  );
});

test('compareKnowledgeSyncImagesV5 and sync protocol messages preserve exact UTF-8 digest ordering', () => {
  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: encoder.encode('base'), meta: {} }],
  });
  const objects = [];
  for (let i = 0; i < 64; i++) {
    objects.push({ kind: 'chunk', bytes: encoder.encode(`item-${i}`), meta: { i } });
  }
  const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects });

  const plan = compareKnowledgeSyncImagesV5(base, remote);
  assert.equal(plan.relation, 'remote-ahead');
  assert.equal(plan.pullObjectIds.length, 64);

  const expectedPullObjectIds = [...plan.pullObjectIds].sort(referenceCompareUtf8);
  assert.deepEqual(plan.pullObjectIds, expectedPullObjectIds);

  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: plan.pullObjectIds,
    wantEventIds: plan.pullEventIds,
    algorithm: 'test',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3]),
    issuedAt: 100,
    expiresAt: 300,
  });
  assert.deepEqual(request.wantObjectIds, expectedPullObjectIds);

  // Out-of-order digest list must be rejected by sync protocol
  const reversed = [...plan.pullObjectIds].reverse();
  assert.throws(
    () =>
      createKnowledgeSyncResponseV1({
        request,
        version: 1,
        kind: 'sync-response',
        responder: 'remote',
        summary: createKnowledgeSyncSummaryV1(remote, keyringRoot),
        relation: 'remote-ahead',
        objectIds: reversed,
        eventIds: plan.pullEventIds,
        algorithm: 'test',
        keyringRoot,
        issuedAt: 100,
        expiresAt: 300,
      }),
    /must be sorted/i,
  );
});
