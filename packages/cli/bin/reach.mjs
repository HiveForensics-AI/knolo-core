import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

// EQL v1 ranks hits before applying LIMIT. One wider run gives both the
// original prefix and the ranks we can reach by changing only LIMIT.
const MAX_LIMIT = 1000;

function measure(core, image, suite, kind) {
  const objects = image.objects
    .filter((o) => !kind || o.kind === kind)
    .map(({ id, kind }) => ({ id, kind, status: 'unseen' }));
  if (!objects.length) throw new Error('No objects in scope for v5 reach.');
  const byId = new Map(objects.map((o) => [o.id, o]));
  const queries = [];

  // Keep a direct hit over a join. For a gap, prefer the smallest increase
  // on a single line. Visiting the file in order breaks ties by line number.
  function record(id, line, limit, rank, parentId) {
    const row = byId.get(id);
    if (!row || row.status === 'direct') return;
    if (rank > limit) {
      if (row.status === 'joined') return;
      if (row.status === 'beyondLimit' && row.rank - row.limit <= rank - limit)
        return;
      row.status = 'beyondLimit';
    } else {
      if (row.status === 'joined' && parentId) return;
      row.status = parentId ? 'joined' : 'direct';
    }
    Object.assign(row, { line, limit, rank, parentId });
  }

  for (const [index, raw] of suite.split(/\r\n?|\n/).entries()) {
    const text = raw.trim();
    if (!text || text.startsWith('#')) continue;
    const line = index + 1;
    let plan;
    try {
      plan = core.parseKnowledgeQueryV5(text);
    } catch {
      // Parse errors can include literals from the suite.
      throw new Error(`Invalid EQL on line ${line}.`);
    }
    const { limit } = plan;
    const { hits } = core.queryKnowledgeImageV5(image, {
      ...plan,
      limit: MAX_LIMIT,
    });
    queries.push({
      line,
      limit,
      returned: Math.min(limit, hits.length),
      atCap: hits.length === MAX_LIMIT,
    });
    for (const [i, hit] of hits.entries()) {
      record(hit.objectId, line, limit, i + 1);
      for (const id of hit.joinedObjectIds ?? []) {
        record(id, line, limit, i + 1, hit.objectId);
      }
    }
  }
  if (!queries.length) throw new Error('Expected at least one EQL query.');
  const counts = { direct: 0, joined: 0, beyondLimit: 0, unseen: 0 };
  for (const row of objects) counts[row.status]++;
  return {
    stateRoot: image.stateRoot,
    maxLimit: MAX_LIMIT,
    counts,
    queries,
    objects,
  };
}

function printReport({ counts, objects, queries }) {
  const { direct, joined, beyondLimit, unseen } = counts;
  console.log(
    `Reached ${direct + joined}/${objects.length} objects (${direct} direct, ${joined} by join only).`
  );
  console.log(`${beyondLimit} beyond LIMIT, ${unseen} unseen.`);
  for (const q of queries) {
    if (!q.returned) console.log(`Line ${q.line}: no hits.`);
    if (q.atCap)
      console.log(`Line ${q.line}: checked only the first ${MAX_LIMIT} hits.`);
  }
  for (const o of objects) {
    if (o.status === 'beyondLimit') {
      console.log(
        `${o.kind} ${o.id}: line ${o.line}, raise LIMIT from ${o.limit} to ${o.rank}${o.parentId ? ' (via join)' : ''}.`
      );
    } else if (o.status === 'unseen') {
      console.log(`${o.kind} ${o.id}: unseen.`);
    }
  }
}

export function runReach(core, args) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      kind: { type: 'string' },
      json: { type: 'boolean' },
      'require-all': { type: 'boolean' },
    },
  });
  if (positionals.length !== 2 || values.kind === '') {
    throw new Error(
      'Usage: knolo v5 reach <image.v5> <queries.eql> [--kind <kind>] [--json] [--require-all]'
    );
  }
  const [imagePath, suitePath] = positionals;
  const image = core.mountKnowledgeImageV5(
    new Uint8Array(readFileSync(imagePath))
  );
  const suite = new TextDecoder('utf-8', { fatal: true }).decode(
    readFileSync(suitePath)
  );
  const report = measure(core, image, suite, values.kind);
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report);
  if (
    values['require-all'] &&
    (report.counts.beyondLimit || report.counts.unseen)
  ) {
    process.exitCode = 3;
  }
}
