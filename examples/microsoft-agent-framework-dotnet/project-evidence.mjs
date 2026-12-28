import { readFile } from 'node:fs/promises';
import {
  mountKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../../packages/core/dist/index.js';

// Reuse Knolo's kernel for byte verification and projection; C# does not
// implement a second V5 parser. Output no context until every check passes.
try {
  const [bundlePath, imagePath, query, sha256, stateRoot, principal, imageId] =
    process.argv.slice(2);
  if (process.argv.length !== 9)
    throw new Error('Invalid projection arguments.');
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  const bytes = await readFile(imagePath);
  const report = verifyKnoloReceiptBundleV1(bundle, bytes);
  const normalizedQuery = query.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (
    report.integrity !== 'record-and-replay' ||
    report.decision !== 'allow' ||
    report.byteSha256 !== sha256 ||
    report.stateRoot !== stateRoot ||
    report.principal !== principal ||
    bundle.receipt.query !== normalizedQuery ||
    bundle.receipt.imageId !== imageId ||
    bundle.receipt.match !== 'all'
  ) {
    console.log(JSON.stringify({ ok: false }));
  } else {
    const image = mountKnowledgeImageV5(bytes);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const quotes = bundle.receipt.returned.map(({ objectId, start, end }) => {
      const object = image.objects.find(
        (candidate) => candidate.id === objectId
      );
      if (object?.kind !== 'chunk')
        throw new Error('Only chunk evidence is supported.');
      return {
        objectId,
        start,
        end,
        text: decoder.decode(object.bytes.subarray(start, end)),
      };
    });
    console.log(JSON.stringify({ ok: true, quotes }));
  }
} catch {
  console.error('Evidence projection rejected.');
  process.exitCode = 1;
}
