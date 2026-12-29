// Additional small, local fixtures for cases missing from the published packs.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const prefix = '前言 billing: ';
const passage = '雨 ☕';
const start = Buffer.byteLength(prefix);
const end = start + Buffer.byteLength(passage);

async function make(name, principal, actions, begin = start, stop = end) {
  const policy = {
    version: 1,
    default: 'deny',
    rules: actions.map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  };
  const image = createKnowledgeImageV5({
    actor: 'shortcuts-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(prefix + passage + ' end'),
        meta: { path: 'notes.txt' },
      },
    ],
  });
  const pack = { byteSha256: sha(image.bytes), stateRoot: image.stateRoot };
  const query = 'FROM chunk SEARCH "billing" LIMIT 1';
  const queryResult = queryKnowledgeImageV5(image, query);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    principal
  );
  const type = 'openclaw-knolo-query-v1';
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type,
    pack,
    principal,
    policy,
    redacted: { caller: true },
    receipt: {
      version: type,
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'notes',
      ...pack,
      query,
      queryResult,
      authorization,
      returned: [
        {
          objectId: authorization.allowedHits[0].objectId,
          start: begin,
          end: stop,
        },
      ],
    },
  };
  verifyKnoloReceiptBundleV1(bundle, image.bytes);
  const bytes = JSON.stringify(bundle);
  const cite = {
    version: 'knolo-verified-answer-v1',
    bundleSha256: 'sha256-' + sha(bytes),
    pack,
  };
  const dir = new URL(
    './Generated/' + name + '/verification/',
    import.meta.url
  );
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('skills.v5', dir), image.bytes);
  await writeFile(new URL('search.receipt.json', dir), bytes);
  await writeFile(new URL('search.cite.json', dir), JSON.stringify(cite));
}

const both = ['query', 'read'];
await make('span', 'box:reader', both);
await make('partial', 'box:reader', both, start + 1);
await make('empty', 'box:reader', both, start, start);
await make('query-only', 'box:reader', ['query']);
await make('other', 'another:reader', both);
