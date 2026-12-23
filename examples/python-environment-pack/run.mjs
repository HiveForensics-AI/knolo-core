import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox } from '../../packages/box/dist/index.js';
import { connect } from './mcp-client.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cli = path.join(root, 'packages/cli/bin/knolo.mjs');
export function receipt(args, { expectFailure = false } = {}) {
  const result = spawnSync(process.execPath, [cli, 'receipt', ...args], {
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.ifError(result.error);
  assert.notEqual(result.status, null, 'receipt process must exit normally');
  if (expectFailure) {
    assert.notEqual(result.status, 0, 'invalid evidence must fail closed');
    return;
  }
  assert.equal(result.status, 0, result.stderr || String(result.error));
  return JSON.parse(result.stdout);
}

export async function runDemo(output) {
  output = path.resolve(output);
  // A new directory prevents this example from overwriting existing artifacts.
  await mkdir(output);
  const imageDir = path.join(output, 'image');
  await buildBox(
    {
      output: imageDir,
      grokHome: output,
      agentId: 'mcp',
      agents: ['mcp'],
      scopes: {
        files: { roots: [path.join(here, 'sources')] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    },
    new Date('2026-12-18T00:00:00.000Z')
  );
  const pin = JSON.parse(
    await readFile(path.join(imageDir, 'pins.json'), 'utf8')
  ).scopes.files;
  const config = path.join(imageDir, 'knolo-mcp-shared.json');
  const image = path.join(imageDir, 'files.v5');
  const client = await connect(
    path.join(root, 'packages/mcp/bin/knolo-mcp.mjs'),
    config
  );
  let search;
  try {
    search = await client.call('knolo_search', {
      query: 'venvselector',
      imageIds: ['files'],
    });
    assert.equal(search.hits.length, 1);
    assert.match(search.hits[0].excerpt, /sys.executable/);
    const hit = search.hits[0];
    const got = await client.call('knolo_get', {
      imageId: 'files',
      objectId: hit.objectId,
      stateRoot: pin.stateRoot,
    });
    assert.match(got.content, /EXACT_INTERPRETER/);
  } finally {
    client.close();
  }
  const bundle = path.join(output, 'query.receipt.json');
  receipt([
    'export',
    search.receipts[0].receiptId,
    '--config',
    config,
    '--out',
    bundle,
  ]);
  const verified = receipt(['verify', bundle, '--pack', image]);
  assert.equal(verified.ok, true);
  const citation = receipt(['cite', bundle, '--pack', image]);
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  const report = {
    license: 'Apache-2.0',
    modelCalled: false,
    pin,
    verified,
    citation,
  };
  await writeFile(
    path.join(output, 'verification.json'),
    `${JSON.stringify(report, null, 2)}\n`
  );
  return { output, image, bundle, report };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (!process.argv[2])
    throw new Error(
      'Usage: node examples/python-environment-pack/run.mjs <new-output-directory>'
    );
  console.log(JSON.stringify((await runDemo(process.argv[2])).report, null, 2));
}
