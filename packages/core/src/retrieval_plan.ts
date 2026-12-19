import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export type RetrievalPlan = {
  version: 'retrieval-v4.0';
  analyzer?: { id: string; digest: string };
  normalize: string;
  scope: {
    namespace?: string[];
    source?: string[];
    requiredPhrases?: string[][];
  };
  generate: string[];
  constrain: string[];
  expand: { enabled: boolean; graph: boolean };
  rescore: string[];
  semantic: { enabled: boolean; grounded: boolean };
  diversify: string;
  /** Normalized result-affecting query settings included in planHash. */
  options: Record<string, unknown>;
  planHash: string;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function createRetrievalPlan(
  input: Omit<RetrievalPlan, 'planHash'>
): RetrievalPlan {
  if (!isPlainObject(input)) {
    throw new TypeError('Retrieval plan input must be a plain object.');
  }
  const { planHash: _ignored, ...rest } = input as Record<string, unknown>;
  const canonical = JSON.stringify(rest);
  if (typeof canonical !== 'string') {
    throw new TypeError('Retrieval plan input must be JSON-serializable.');
  }
  return {
    ...(rest as Omit<RetrievalPlan, 'planHash'>),
    planHash: `sha256-${sha256Hex(getTextEncoder().encode(canonical))}`,
  };
}
