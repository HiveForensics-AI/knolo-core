# First 5 minutes

Start from documents you already have. Pack them into a V5 Knowledge Image,
query that image, and check the query receipt. Knolo does not call a model.
A receipt confirms that the image bytes and the query plan match. It is not
a truth verdict. It does not mean a claim is proven.

Published packages for this path are `@knolo/core@6.2.8` and
`@knolo/cli@6.2.14`. From a checkout, build `@knolo/core` first and run
`npm run knolo --` in place of `npx knolo`.

Longer guides live at [https://www.knolo.dev/docs](https://www.knolo.dev/docs).

## 1. Put documents in a folder

```bash
mkdir -p docs
printf '%s\n' 'Annual enterprise refunds are available within 30 days.' \
  > docs/refunds.md
printf '%s\n' 'Support replies within one business day.' \
  > docs/support.md
```

`.md` and `.txt` files are enough for the TypeScript path below. The skill
packer also reads `.json`.

## 2. Build a V5 image from that folder

Install the published packages, or use a checkout after
`npm run build --workspace @knolo/core`.

```bash
npm install @knolo/core @knolo/cli
```

```js
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '@knolo/core';

const dir = './docs';
const objects = readdirSync(dir)
  .filter((name) => name.endsWith('.md') || name.endsWith('.txt'))
  .sort()
  .map((name) => ({
    kind: 'chunk',
    bytes: new Uint8Array(readFileSync(join(dir, name))),
    meta: { source: name },
  }));

const image = createKnowledgeImageV5({ actor: 'local', objects });
writeFileSync('./knowledge.v5', image.bytes);

const verification = verifyKnowledgeImageV5(image.bytes);
const result = queryKnowledgeImageV5(
  image.bytes,
  'FROM chunk SEARCH "refunds" LIMIT 5'
);
verifyKnowledgeQueryResultV5(image.bytes, result);

console.log({
  verified: verification.valid,
  stateRoot: verification.stateRoot,
  hits: result.hits.length,
  planRoot: result.planRoot,
  resultRoot: result.resultRoot,
});
```

`createKnowledgeImageV5` writes a genesis V5 image. `stateRoot` identifies
those bytes. `verifyKnowledgeImageV5` checks the container. The query result
is the receipt: `stateRoot`, `planRoot`, `resultRoot`, and the hit list.
`verifyKnowledgeQueryResultV5` replays that plan against the same image. A
passing check means the receipt matches the image and the plan. It does not
mean the documents are true.

EQL `SEARCH` matches every space-separated term as a substring. An optional
`textQuery` plan is a different whole-word matcher.

## 3. Same path with the CLI

`knolo skill pack` reads a skill folder. Put the documents in `knowledge/`.
`knolo research package` takes files, not a directory: pass `--source` once
per file.

```bash
npx knolo skill init notes
cp docs/*.md notes/knowledge/
npx knolo skill pack notes --out dist/notes.knolo-skill
npx knolo query 'FROM chunk SEARCH "refunds" LIMIT 5' \
  --pack dist/notes.knolo-skill/knowledge.v5 \
  --receipt ./query-result.json
npx knolo explain ./query-result.json \
  --pack dist/notes.knolo-skill/knowledge.v5
```

`skill pack` writes `knowledge.v5` plus the image SHA-256 and `stateRoot` in
`manifest.json`. `query --receipt` writes the V5 query result.
`explain` runs `verifyKnowledgeQueryResultV5` against that image. A
`verified: true` result means the receipt matches the bytes and the plan.

The same query and explain commands work on a research pack:

```bash
npx knolo research package \
  --question "What is the refund window?" \
  --agent local \
  --source docs/refunds.md \
  --source docs/support.md \
  --out ./knowledge.knolo
npx knolo query 'FROM chunk SEARCH "refunds" LIMIT 5' \
  --pack ./knowledge.knolo --receipt ./query-result.json
npx knolo explain ./query-result.json --pack ./knowledge.knolo
```

`knolo research package --source docs` fails because `--source` must be a
file.

## What this path does not do

This path does not migrate a V4 pack. If you already have V4 bytes, use
[Migrate a V4 pack to V5](v4-to-v5-migration.md).

`npx create-knolo-app` still scaffolds a V4-compatible retrieval workspace.
Hub search and `knolo add` install a published pack. Neither step is
required to pack a local folder.

KAR, composition, and Cortex sit on a V5 image after it exists. They are
separate entries. See [KAR](../kar/README.md),
[composition](../composition/README.md), and [Cortex](../cortex/README.md).
