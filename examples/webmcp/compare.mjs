import { canonicalCbor, verifyKnoloReceiptBundleV1 } from '@knolo/core';

function same(left, right) {
  const a = canonicalCbor(left);
  const b = canonicalCbor(right);
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function replay(bundle, image) {
  const report = verifyKnoloReceiptBundleV1(bundle, image);
  if (report.integrity !== 'record-and-replay' || report.decision !== 'allow') {
    throw new Error('Choose two allowed query receipts.');
  }
  const { query, queryResult, authorization } = bundle.receipt;
  const { limit, ...plan } = queryResult.plan;
  if (!plan.textQuery || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error(
      'Both searches need a text plan with a positive hit limit.'
    );
  }
  return {
    principal: report.principal,
    query,
    plan,
    limit,
    hits: authorization.allowedHits,
  };
}

export function compareWindows(first, second, image) {
  // Both replays must succeed against the same bytes. Compare the effective
  // plans too. Identical query labels alone do not establish the same search.
  const [a, b] = [replay(first, image), replay(second, image)].sort(
    (left, right) => left.limit - right.limit
  );
  if (
    a.principal !== b.principal ||
    a.query !== b.query ||
    !same(a.plan, b.plan)
  ) {
    throw new Error('The principal, query or search plan differs.');
  }
  if (a.limit === b.limit) throw new Error('Choose two different hit limits.');
  if (!same(a.hits, b.hits.slice(0, a.hits.length))) {
    throw new Error('The wider search does not preserve the earlier hits.');
  }
  // Count replayed, authorized hits. A receipt can contain fewer excerpts.
  return {
    narrowLimit: a.limit,
    narrowHits: a.hits.length,
    wideLimit: b.limit,
    wideHits: b.hits.length,
  };
}

export function shareCounts(context, summary, signal) {
  const { narrowLimit, narrowHits, wideLimit, wideHits } = summary;
  const counts = { narrowLimit, narrowHits, wideLimit, wideHits };
  return context.registerTool(
    {
      name: 'knolo_search_windows',
      description:
        'Read the limits and authorized hit counts of two replayed Knolo searches. More hits mean more material to review. Equal counts do not establish completeness or truth.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      outputSchema: {
        type: 'object',
        properties: Object.fromEntries(
          Object.keys(counts).map((field) => [
            field,
            { type: 'integer', minimum: 0 },
          ])
        ),
        required: Object.keys(counts),
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      async execute(args = {}) {
        signal.throwIfAborted();
        if (
          !args ||
          typeof args !== 'object' ||
          Array.isArray(args) ||
          Object.keys(args).length
        ) {
          throw new Error('This tool takes no arguments.');
        }
        return { ...counts };
      },
    },
    { signal }
  );
}
