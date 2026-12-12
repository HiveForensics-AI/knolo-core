// Run after "knolo receipt verify". Replay alone can succeed for an empty search.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const [file, receiptId, imageId, objectId, stateRoot, ...extra] =
  process.argv.slice(2);
if (
  !file ||
  !receiptId ||
  !imageId ||
  !objectId ||
  !stateRoot ||
  extra.length
) {
  console.error(
    'Usage: node check-hit.mjs BUNDLE RECEIPT_ID IMAGE_ID OBJECT_ID STATE_ROOT'
  );
  process.exit(2);
}

try {
  const bytes = await readFile(file);
  const { type, pack, receipt } = JSON.parse(
    bytes.toString('utf8').replace(/^\uFEFF/, '')
  );
  if (
    type !== 'openclaw-knolo-query-v1' ||
    receipt.receiptId !== receiptId ||
    receipt.imageId !== imageId ||
    receipt.stateRoot !== stateRoot ||
    pack.stateRoot !== stateRoot ||
    receipt.authorization.decision !== 'allow' ||
    !receipt.authorization.allowedHits.some(
      (hit) => hit.objectId === objectId
    ) ||
    !receipt.returned.some((entry) => entry.objectId === objectId)
  ) {
    throw new Error('Unmatched hit');
  }
  const bundleSha256 = `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
  console.log(JSON.stringify({ bundleSha256, pack }));
} catch {
  console.error('Could not match the selected search hit to this bundle.');
  process.exitCode = 1;
}
