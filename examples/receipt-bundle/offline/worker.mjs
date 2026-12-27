import { verifyKnoloReceiptBundleV1 } from '../../../packages/core/dist/index.js';

const MiB = 1024 * 1024;

async function check(file, image, expected) {
  let bundle;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer()
    );
    bundle = JSON.parse(text);
  } catch {
    return { error: 'Cannot read UTF-8 JSON.' };
  }
  if (bundle?.version === 'knolo-receipt-export-manifest-v1') {
    return { error: 'This is an index. Select the individual receipt files.' };
  }
  if (bundle?.version === 'knolo-verified-answer-v1') {
    return { error: 'This is a citation. Select the receipt it points to.' };
  }
  try {
    const report = verifyKnoloReceiptBundleV1(bundle, image);
    if (expected && expected !== report.byteSha256) {
      return { error: 'The image differs from the expected SHA-256.' };
    }
    return { report };
  } catch {
    return { error: 'Check the original bundle and the image edition.' };
  }
}

export async function checkFiles(image, files, expected = '') {
  if (!image || !files.length)
    return { error: 'Choose an image and at least one bundle.' };
  if (image.size > 32 * MiB)
    return { error: 'Image over 32 MiB. Use the CLI.' };
  if (files.length > 32 || files.reduce((n, f) => n + f.size, 0) > 16 * MiB)
    return { error: 'Choose up to 32 bundles totalling at most 16 MiB.' };
  if (expected && !/^[0-9a-f]{64}$/.test(expected))
    return {
      error: 'Use 64 lowercase hex digits for the expected image SHA-256.',
    };
  const bytes = new Uint8Array(await image.arrayBuffer());
  const rows = [];
  for (const file of files) rows.push(await check(file, bytes, expected));
  return { rows };
}

if (typeof self !== 'undefined') {
  self.onmessage = async ({ data }) => {
    try {
      self.postMessage(await checkFiles(data.image, data.files, data.expected));
    } catch {
      self.postMessage({ error: 'Could not read the image. Choose it again.' });
    }
  };
}
