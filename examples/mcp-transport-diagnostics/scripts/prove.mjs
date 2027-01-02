// Search the pinned image over MCP and take the receipt through
// export, verify and cite. Then check that altered inputs are refused.
// Usage: node scripts/prove.mjs [--write]   (--write refreshes proof/)
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  bins,
  firstText,
  imagePath,
  proofDir,
  readJson,
  runNode,
  withKnolo,
  writeJson,
  writeMcpConfig,
} from './lib.mjs';

export const QUERY = 'request timed out stdout newline';

const knolo = (...args) => runNode(bins.cli, args);

async function succeed(...args) {
  const result = await knolo(...args);
  if (result.code !== 0) {
    throw new Error(`knolo ${args.slice(0, 2).join(' ')}: ${result.stderr}`);
  }
  return JSON.parse(result.stdout);
}

async function call(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(firstText(result));
  return JSON.parse(firstText(result));
}

/** Write a copy of the image with one bit changed in the middle. */
export function writeTamperedImage(file) {
  const bytes = readFileSync(imagePath);
  bytes[Math.floor(bytes.length / 2)] ^= 1;
  writeFileSync(file, bytes);
  return file;
}

/** Run the whole receipt workflow inside `dir`. */
export async function prove(dir) {
  const auditDir = path.join(dir, 'audit');
  const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), { auditDir });

  const session = await withKnolo(config, async (client) => {
    const search = await call(client, 'knolo_search', {
      query: QUERY,
      limit: 3,
    });
    const [hit] = search.hits;
    const { imageId, objectId, stateRoot } = hit;
    const passage = await call(client, 'knolo_get', {
      imageId,
      objectId,
      stateRoot,
    });
    const verified = await call(client, 'knolo_verify', { imageId });
    return { hit, passage, verified: verified.results };
  });

  const bundle = path.join(dir, 'search.receipt.json');
  const exported = await knolo(
    ...['receipt', 'export', session.hit.receiptId, '--config', config],
    ...['--redact', '--out', bundle]
  );
  if (exported.code !== 0) throw new Error(exported.stderr);
  const [verify, cite] = await Promise.all([
    succeed('receipt', 'verify', bundle, '--pack', imagePath),
    succeed('receipt', 'cite', bundle, '--pack', imagePath),
  ]);

  // Each of these must be refused.
  const tampered = writeTamperedImage(path.join(dir, 'tampered.v5'));
  const wrongPin = path.join(dir, 'wrong-pin.receipt.json');
  const editedQuery = path.join(dir, 'edited-query.receipt.json');
  const wrong = readJson(bundle);
  wrong.pack.byteSha256 = '0'.repeat(64);
  writeJson(wrongPin, wrong);
  writeFileSync(
    editedQuery,
    readFileSync(bundle, 'utf8').replaceAll(QUERY, 'a different question')
  );
  const attempts = {
    'verify with one bit of the image changed': [
      ...['receipt', 'verify', bundle, '--pack', tampered],
    ],
    'cite with one bit of the image changed': [
      ...['receipt', 'cite', bundle, '--pack', tampered],
    ],
    'verify a receipt that names another digest': [
      ...['receipt', 'verify', wrongPin, '--pack', imagePath],
    ],
    'verify a receipt whose query was edited': [
      ...['receipt', 'verify', editedQuery, '--pack', imagePath],
    ],
  };
  const rejections = Object.fromEntries(
    await Promise.all(
      Object.entries(attempts).map(async ([label, args]) => {
        const { code, stdout, stderr } = await knolo(...args);
        return [label, { exitCode: code, stdout, stderr: stderr.trim() }];
      })
    )
  );
  return { session, bundle, verify, cite, rejections };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mcp-diag-proof-'));
  try {
    const { session, bundle, verify, cite, rejections } = await prove(dir);
    if (process.argv.includes('--write')) {
      const receipts = path.join(proofDir, 'receipts');
      mkdirSync(receipts, { recursive: true });
      copyFileSync(bundle, path.join(receipts, 'search.receipt.json'));
      writeJson(path.join(proofDir, 'verify-output.json'), verify);
      writeJson(path.join(proofDir, 'cite-output.json'), cite);
      writeJson(path.join(proofDir, 'rejections.json'), rejections);
    }
    const source = session.hit.excerpt.split('\n', 2);
    console.log(
      JSON.stringify(
        { query: QUERY, source, verify, cite, rejections },
        null,
        2
      )
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
