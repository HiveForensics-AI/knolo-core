import type { QueryReceipt } from '../receipt.js';
import { createRetrievalPlan } from '../retrieval_plan.js';
import { normalize, parsePhrases } from '../tokenize.js';
import { sha256Hex } from '../utils/sha256.js';
import { getTextEncoder } from '../utils/utf8.js';

type FieldOrder = { readonly [field: string]: true | FieldOrder };

/**
 * Field order of a V4 retrieval plan in core 6.2.6 and earlier.
 * Published traces depend on it, so it must not change.
 */
const PLAN_FIELDS_6_2_6: FieldOrder = {
  version: true,
  analyzer: { id: true, digest: true },
  normalize: true,
  scope: { namespace: true, source: true, requiredPhrases: true },
  generate: true,
  constrain: true,
  expand: { enabled: true, graph: true },
  rescore: true,
  semantic: { enabled: true, grounded: true },
  diversify: true,
  options: {
    topK: true,
    minScore: true,
    namespace: true,
    source: true,
    requiredPhrases: true,
    queryExpansion: {
      enabled: true,
      docs: true,
      terms: true,
      weight: true,
      minTermLength: true,
    },
    graph: { expand: true, maxExtraTerms: true, predicates: true },
    semantic: {
      enabled: true,
      mode: true,
      topN: true,
      minLexConfidence: true,
      minSemanticScore: true,
      force: true,
      blend: { enabled: true, wLex: true, wSem: true },
      provider: true,
      sidecarPath: true,
      sidecar: true,
      queryEmbedding: true,
    },
  },
};

/**
 * True when an earlier core wrote this replay hash for the same retrieval.
 * `receipt` must come from a fresh query, see `replayHashBeforeSortedPlans`.
 */
export function isReplayHashOfEarlierCore(
  replayHash: string,
  receipt: QueryReceipt,
  query: string
): boolean {
  if (replayHashBeforeSortedPlans(receipt) === replayHash) return true;
  const earlier = receiptWithWholeQuotedWords(receipt, query);
  return (
    earlier !== undefined &&
    (earlier.replayHash === replayHash ||
      replayHashBeforeSortedPlans(earlier) === replayHash)
  );
}

/**
 * Core 6.2.7 and earlier wrote a quoted word such as "node.js" into the plan as
 * one entry, "node js". The plan now lists "node" and "js", as the query always
 * searched them. So the hits are the same, and only the plan and the hashes
 * over it differ. Returns undefined when no quoted word is split.
 */
function receiptWithWholeQuotedWords(
  receipt: QueryReceipt,
  query: string
): QueryReceipt | undefined {
  const requiredPhrases = parsePhrases(query).map((words) =>
    words.map(normalize)
  );
  if (requiredPhrases.flat().every((word) => word && !/\s/.test(word))) {
    return undefined;
  }
  const { planHash: _planHash, ...fields } = receipt.plan;
  const plan = createRetrievalPlan({
    ...fields,
    scope: { ...fields.scope, requiredPhrases },
    options: { ...fields.options, requiredPhrases },
  });
  const { replayHash: _replayHash, verified, ...rest } = receipt;
  const partial = { ...rest, plan };
  return { ...partial, replayHash: hashJson(partial), verified };
}

/**
 * Return the replay hash that core 6.2.6 and earlier wrote for this receipt.
 *
 * Those versions hashed the retrieval plan, and the receipt around it, with
 * the plan fields in the order above. Core 6.2.7 sorts them first, so the same
 * retrieval got a new `planHash` and a new `replayHash`. The receipt passed in
 * must come from a fresh query, so an accepted hash still commits the plan,
 * the hits, and the evidence spans.
 *
 * Returns undefined when the plan has a field those versions did not write.
 */
export function replayHashBeforeSortedPlans(
  receipt: QueryReceipt
): string | undefined {
  const { planHash: _planHash, ...fields } = receipt.plan;
  const plan = inFieldOrder(fields, PLAN_FIELDS_6_2_6);
  if (!plan) return undefined;
  const { replayHash: _replayHash, verified: _verified, ...rest } = receipt;
  return hashJson({
    ...rest,
    analyzer: plan.analyzer,
    plan: { ...plan, planHash: hashJson(plan) },
  });
}

function inFieldOrder(
  value: Record<string, unknown>,
  order: FieldOrder
): Record<string, unknown> | undefined {
  if (Object.keys(value).some((field) => !hasOwn(order, field))) {
    return undefined;
  }
  const ordered: Record<string, unknown> = {};
  for (const [field, nested] of Object.entries(order)) {
    const entry = value[field];
    if (entry === undefined) continue;
    if (nested === true) {
      ordered[field] = entry;
      continue;
    }
    const child = inFieldOrder(entry as Record<string, unknown>, nested);
    if (!child) return undefined;
    ordered[field] = child;
  }
  return ordered;
}

function hasOwn(value: object, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, field);
}

function hashJson(value: unknown): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(value)))}`;
}
