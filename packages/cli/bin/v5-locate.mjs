import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const usage =
  'Usage: knolo v5 locate <image.v5> --source <Box label> --line <number> [--json] [--receipt <file>]';

function coordinates(args) {
  const { positionals, values, tokens } = parseArgs({
    args,
    allowPositionals: true,
    tokens: true,
    options: {
      image: { type: 'string' },
      source: { type: 'string' },
      line: { type: 'string' },
      json: { type: 'boolean' },
      receipt: { type: 'string' },
    },
  });
  const names = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
  if (new Set(names).size !== names.length) throw new Error(usage);
  const file = values.image ?? positionals[0];
  if (
    !file ||
    positionals.length !== (values.image === undefined ? 1 : 0) ||
    !values.source ||
    values.receipt === ''
  )
    throw new Error(usage);
  const line = Number(values.line);
  if (!Number.isSafeInteger(line) || line < 1 || String(line) !== values.line) {
    throw new Error('--line must be a positive integer in decimal notation.');
  }
  return { ...values, file, line };
}

// The path is a stored Box label, never a file to open. Several objects may
// share a label and a range, for example in bundled skill images.
function coveringChunks(image, source, line) {
  const hits = [];
  for (const { id, kind, meta } of image.objects) {
    if (
      kind !== 'chunk' ||
      meta?.path !== source ||
      (meta.scope !== 'files' && meta.scope !== 'skills') ||
      typeof meta.locator !== 'string'
    )
      continue;
    const range = /^lines ([1-9][0-9]*)-([1-9][0-9]*)$/u.exec(meta.locator);
    if (!range) continue;
    const startLine = Number(range[1]);
    const endLine = Number(range[2]);
    if (
      !Number.isSafeInteger(startLine) ||
      !Number.isSafeInteger(endLine) ||
      startLine > line ||
      endLine < line
    )
      continue;
    hits.push({
      objectId: id,
      scope: meta.scope,
      locator: meta.locator,
      startLine,
      endLine,
    });
  }
  return hits.sort(
    (a, b) =>
      a.startLine - b.startLine ||
      a.endLine - b.endLine ||
      (a.objectId < b.objectId ? -1 : a.objectId > b.objectId ? 1 : 0)
  );
}

export function runV5Locate(core, args) {
  const { file, source, line, receipt, json } = coordinates(args);
  const bytes = readFileSync(file);
  if (!core.isKnowledgeImageV5(bytes)) {
    throw new Error('v5 locate requires a V5 Knowledge Image.');
  }
  const image = core.mountKnowledgeImageV5(bytes);
  const hits = coveringChunks(image, source, line);
  if (receipt) {
    if (hits.length !== 1) {
      throw new Error(
        `--receipt requires exactly one matching chunk. Found ${hits.length}.`
      );
    }
    // Replay the object and range together. Only use the mounted ID and
    // the fixed grammar above. Keep the user's path out of the query.
    const { objectId, scope, locator } = hits[0];
    const result = core.queryKnowledgeImageV5(
      image,
      `FROM chunk WHERE id = "${objectId}" AND meta.scope = "${scope}" AND meta.locator = "${locator}" LIMIT 1`
    );
    writeFileSync(receipt, `${JSON.stringify(result, null, 2)}\n`, {
      flag: 'wx',
    });
  }
  if (json) {
    console.log(
      JSON.stringify(
        { stateRoot: image.stateRoot, source, line, hits },
        null,
        2
      )
    );
    return;
  }
  if (!hits.length) console.log('No Box chunk covers this line.');
  for (const hit of hits) {
    console.log(`${hit.scope}  ${hit.locator}  ${hit.objectId}`);
  }
}
