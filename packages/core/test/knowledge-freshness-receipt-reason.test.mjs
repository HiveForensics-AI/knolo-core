import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

function makeReceiptFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode(
          '---\nreview_by: 2026-01-01\nowner: ops\nsource: docs/a.md\n---\nExpired doc.'
        ),
        meta: { path: 'docs/a.md' },
      },
    ],
  });
  const receipt = checkKnowledgeImageFreshnessV5(image.bytes, {
    asOf: '2026-06-01',
  });
  return { image, receipt };
}

test('verifyKnowledgeFreshnessReceiptV1 names the offending pack pin, entry, finding, or JSON path', () => {
  const { receipt } = makeReceiptFixture();

  // Pack pin shape & value diagnostics
  const missingBytes = structuredClone(receipt);
  delete missingBytes.pack.bytes;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(missingBytes),
    /Freshness receipt pack pin shape is invalid\. pack is missing "bytes"\./
  );

  const extraPackKey = structuredClone(receipt);
  extraPackKey.pack.extra = 1;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(extraPackKey),
    /Freshness receipt pack pin shape is invalid\. pack has unexpected field "extra"\./
  );

  const badPackSha = structuredClone(receipt);
  badPackSha.pack.sha256 = 'xyz';
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badPackSha),
    /Freshness receipt pack pin values are invalid\. pack\.sha256 must be a 64-character lowercase hex string\./
  );

  const badPackStateRoot = structuredClone(receipt);
  badPackStateRoot.pack.stateRoot = 'bad';
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badPackStateRoot),
    /Freshness receipt pack pin values are invalid\. pack\.stateRoot must be a sha256 digest\./
  );

  const badPackBytes = structuredClone(receipt);
  badPackBytes.pack.bytes = -1;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badPackBytes),
    /Freshness receipt pack pin values are invalid\. pack\.bytes must be a non-negative safe integer\./
  );

  // Entry field diagnostics
  const badEntryStatus = structuredClone(receipt);
  badEntryStatus.entries[0].status = 'unknown';
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badEntryStatus),
    /Freshness receipt entries\[0\] is malformed\. entries\[0\]\.status must be/
  );

  const badEntryDays = structuredClone(receipt);
  badEntryDays.entries[0].daysRemaining = 1.5;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badEntryDays),
    /Freshness receipt entries\[0\] is malformed\. entries\[0\]\.daysRemaining must be a safe integer or null\./
  );

  // Finding field diagnostics
  const badFindingCode = structuredClone(receipt);
  badFindingCode.findings[0].code = 'made-up';
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badFindingCode),
    /Freshness receipt findings\[0\] is malformed\. findings\[0\]\.code must be/
  );

  const badFindingSeverity = structuredClone(receipt);
  badFindingSeverity.findings[0].severity = 'critical';
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badFindingSeverity),
    /Freshness receipt findings\[0\] is malformed\. findings\[0\]\.severity must be "error" or "warning"\./
  );

  const badFindingDetail = structuredClone(receipt);
  badFindingDetail.findings[0].detail = '';
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(badFindingDetail),
    /Freshness receipt findings\[0\] is malformed\. findings\[0\]\.detail must be a non-empty string\./
  );

  // Recursive plain-JSON path diagnostics
  const nanReceipt = structuredClone(receipt);
  nanReceipt.summary.total = Number.NaN;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(nanReceipt),
    /Freshness receipt contains invalid number\. receipt\.summary\.total must be a finite number \(not -0\)\./
  );

  const sparseReceipt = structuredClone(receipt);
  sparseReceipt.entries = new Array(1);
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(sparseReceipt),
    /Freshness receipt contains sparse array\. receipt\.entries\[0\] must not be a sparse hole\./
  );

  const nonPlainReceipt = structuredClone(receipt);
  nonPlainReceipt.policy = new Date();
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(nonPlainReceipt),
    /Freshness receipt contains non-plain object\. receipt\.policy must be a plain object\./
  );

  const circularReceipt = structuredClone(receipt);
  circularReceipt.summary.self = circularReceipt.summary;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(circularReceipt),
    /Freshness receipt contains circular reference\. receipt\.summary\.self is circular\./
  );
});

test('verifyKnowledgeFreshnessReceiptV1 fails closed on revoked Proxies, throwing getters, and -0 without leaking TypeError', () => {
  const { receipt } = makeReceiptFixture();
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  const domainError = (pattern) => (err) =>
    err instanceof Error &&
    !(err instanceof TypeError) &&
    pattern.test(err.message);

  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(revokedObj),
    domainError(
      /Freshness receipt contains unreadable object\. receipt could not be read\./
    )
  );

  const revokedPack = structuredClone(receipt);
  revokedPack.pack = revokedObj;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(revokedPack),
    domainError(
      /Freshness receipt contains unreadable object\. receipt\.pack could not be read\./
    )
  );

  const revokedEntries = structuredClone(receipt);
  revokedEntries.entries = revokedArr;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(revokedEntries),
    domainError(
      /Freshness receipt contains unreadable object\. receipt\.entries could not be read\./
    )
  );

  const revokedFindings = structuredClone(receipt);
  revokedFindings.findings = revokedArr;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(revokedFindings),
    domainError(
      /Freshness receipt contains unreadable object\. receipt\.findings could not be read\./
    )
  );

  const throwingPackGetter = structuredClone(receipt);
  throwingPackGetter.pack = {
    get sha256() {
      throw new TypeError('pack-sha256-boom');
    },
    stateRoot: receipt.pack.stateRoot,
    bytes: receipt.pack.bytes,
  };
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(throwingPackGetter),
    domainError(
      /Freshness receipt contains unreadable object\. receipt\.pack\.sha256 could not be read\./
    )
  );

  const throwingPackOwnKeys = structuredClone(receipt);
  throwingPackOwnKeys.pack = new Proxy(
    {},
    {
      ownKeys() {
        throw new TypeError('ownKeys-boom');
      },
    }
  );
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(throwingPackOwnKeys),
    domainError(
      /Freshness receipt contains unreadable object\. receipt\.pack could not be read\./
    )
  );

  const negZeroBytes = structuredClone(receipt);
  negZeroBytes.pack.bytes = -0;
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(negZeroBytes),
    domainError(
      /Freshness receipt contains invalid number\. receipt\.pack\.bytes must be a finite number \(not -0\)\./
    )
  );
});
