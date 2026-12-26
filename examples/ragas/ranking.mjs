import assert from 'node:assert/strict';

// Use the live service result, including its order. A receipt alone does
// not say which of several mounts an evaluator meant to benchmark.
export async function verifiedRanking(service, caller, target, query, limit) {
  assert.ok(Number.isSafeInteger(limit) && limit > 0, 'supply a search limit');
  const { imageId, stateRoot } = target;
  const { hits, receipts } = await service.search(
    { imageIds: [imageId], query, limit },
    caller
  );
  assert.equal(receipts.length, 1, 'expected one receipt');
  const receipt = receipts[0];
  assert.equal(receipt.imageId, imageId, 'unexpected mount');
  assert.equal(receipt.stateRoot, stateRoot, 'unexpected image revision');
  await service.verifyReceipt(receipt.receiptId);

  const ids = hits.map((hit) => {
    for (const key of [
      'imageId',
      'stateRoot',
      'planRoot',
      'resultRoot',
      'receiptId',
      'match',
    ]) {
      assert.equal(
        hit[key],
        receipt[key],
        'hit and receipt disagree on ' + key
      );
    }
    return hit.objectId;
  });
  assert.equal(new Set(ids).size, ids.length, 'duplicate hit');
  return {
    imageId,
    stateRoot,
    limit,
    match: receipt.match,
    retrieved_context_ids: ids,
  };
}
