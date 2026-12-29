import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { verifyKnoloReceiptBundleV1 } from '../../packages/core/dist/index.js';

const bundlePath = process.argv[2];
const imagePath = process.argv[3];
if (!bundlePath || !imagePath) {
  console.error(
    'Usage: node examples/receipt-bundle/verify.mjs <bundle.json> <image>'
  );
  process.exit(2);
}

const bundle = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(resolve(bundlePath))));
const image = readFileSync(resolve(imagePath));
const report = verifyKnoloReceiptBundleV1(bundle, image);
console.log(JSON.stringify(report, null, 2));
