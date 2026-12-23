import { mountKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import { citeReceiptBundle } from '../../packages/knolo-tools/dist/index.js';

// Only recorded byte ranges belong in the view. A query can have more
// matching or authorized objects than the search actually returned.
export function readExcerpts(raw, bytes, expectedDigest) {
  const bundle = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(raw)
  );
  const { report, answer } = citeReceiptBundle(bundle, bytes, raw);
  // A redacted query can replay without a recordDigest. Pin the exact
  // receipt bytes independently before displaying any recorded ranges.
  if (answer.bundleSha256 !== expectedDigest) {
    throw new Error('The receipt differs from the trusted citation.');
  }
  if (report.integrity !== 'record-and-replay') {
    throw new Error('Choose a portable query receipt.');
  }
  const { returned } = bundle.receipt;
  if (
    returned.length > 40 ||
    returned.reduce((n, r) => n + r.end - r.start, 0) > 65536
  ) {
    throw new Error(
      'This example displays up to 40 spans and 64 KiB in total.'
    );
  }

  const image = mountKnowledgeImageV5(bytes);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const spans = returned.map(({ objectId, start, end }) => {
    const object = image.objects.find((o) => o.id === objectId);
    const text = decoder.decode(object.bytes.subarray(start, end));
    return { objectId, start, end, text };
  });
  return {
    receiptId: report.receiptId,
    bundleSha256: answer.bundleSha256,
    byteSha256: report.byteSha256,
    stateRoot: report.stateRoot,
    decision: report.decision,
    spans,
  };
}
