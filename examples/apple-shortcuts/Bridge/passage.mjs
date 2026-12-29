import './utf8.mjs';
import {
  evaluateKnowledgeQueryPolicyV5,
  mountKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';

export function read(citeJSON, receiptJSON, sha, image64, position) {
  const cite = JSON.parse(citeJSON.replace(/^\uFEFF/, ''));
  if (
    cite?.version !== 'knolo-verified-answer-v1' ||
    cite.bundleSha256 !== sha ||
    !cite.pack ||
    Object.keys(cite).some(
      (k) => !['version', 'bundleSha256', 'pack'].includes(k)
    ) ||
    Object.keys(cite.pack).some(
      (k) => !['byteSha256', 'stateRoot', 'reference'].includes(k)
    )
  )
    return { error: 'citation' };

  const bundle = JSON.parse(receiptJSON.replace(/^\uFEFF/, ''));
  const bytes = Uint8Array.fromBase64(image64);
  const report = verifyKnoloReceiptBundleV1(bundle, bytes);
  if (
    cite.pack?.byteSha256 !== report.byteSha256 ||
    cite.pack.stateRoot !== report.stateRoot ||
    cite.pack.reference !== bundle.pack.reference
  )
    return { error: 'citation' };

  // This action is for a Box reader. Never adopt a caller from the input.
  if (
    report.integrity !== 'record-and-replay' ||
    report.principal !== 'box:reader'
  )
    return { error: 'reader' };
  const span = bundle.receipt.returned[position - 1];
  if (!span || span.start === span.end) return { error: 'position' };
  const image = mountKnowledgeImageV5(bytes);
  const access = evaluateKnowledgeQueryPolicyV5(
    image,
    bundle.receipt.queryResult,
    bundle.policy,
    'box:reader',
    'read'
  );
  if (
    !access.allowedHits.some(
      (hit) => hit.objectId === span.objectId && hit.kind === 'chunk'
    )
  )
    return { error: 'reader' };

  const chunk = image.objects.find((o) => o.id === span.objectId);
  return { bytes: chunk.bytes.subarray(span.start, span.end).toBase64() };
}
