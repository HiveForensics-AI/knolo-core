/*
 * patch.ts
 *
 * Produces a compact, deterministic “context patch” from ranked hits.
 */

import type { Hit } from './query.js';

export type ContextPatch = {
  background: string[];
  snippets: Array<{ text: string; source?: string }>;
  definitions: Array<{ term: string; def: string; evidence?: number[] }>;
  facts: Array<{ s: string; p: string; o: string; evidence?: number[] }>;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function makeContextPatch(
  hits: Hit[],
  opts: { budget?: 'mini' | 'small' | 'full' } = {}
): ContextPatch {
  if (!Array.isArray(hits)) {
    throw new TypeError('Context patch hits must be an array.');
  }
  if (!isPlainObject(opts)) {
    throw new TypeError('Context patch options must be a plain object.');
  }
  const rawBudget = hasOwn(opts, 'budget') ? opts.budget : undefined;
  const budget = rawBudget === undefined ? 'small' : rawBudget;
  const limits = {
    mini: { snippets: 3, chars: 240 },
    small: { snippets: 6, chars: 420 },
    full: { snippets: 10, chars: 900 },
  } as const;
  if (
    typeof budget !== 'string' ||
    !Object.prototype.hasOwnProperty.call(limits, budget)
  ) {
    const label =
      typeof budget === 'string'
        ? budget
        : budget === null
          ? 'null'
          : typeof budget;
    throw new Error(`Unknown context patch budget: ${label}.`);
  }
  const limit = limits[budget as keyof typeof limits];
  const count = Math.min(hits.length, limit.snippets);
  const snippets: Array<{ text: string; source?: string }> = [];
  for (let i = 0; i < count; i++) {
    if (!hasOwn(hits, String(i))) {
      throw new TypeError('Context patch hits must not contain sparse holes.');
    }
    const h = hits[i];
    const text = isPlainObject(h) && hasOwn(h, 'text') ? h.text : undefined;
    if (typeof text !== 'string') {
      throw new TypeError('Each context patch hit must be a plain object with own string text.');
    }
    const source = hasOwn(h, 'source') ? h.source : undefined;
    if (source !== undefined && typeof source !== 'string') {
      throw new TypeError('Context patch hit source must be a string when provided.');
    }
    snippets.push({
      text: truncate(text, limit.chars),
      source,
    });
  }
  // Build background summary from first two snippets by extracting first sentence
  const background = snippets.slice(0, 2).map((s) => firstSentence(s.text));
  return {
    background,
    snippets,
    definitions: [],
    facts: [],
  };
}

function firstSentence(text: string): string {
  const m = text.match(/^(.{10,200}?[.!?])(?:\s|$)/s);
  if (m) return m[1];
  return prefix(text, 160);
}

function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? prefix(text, maxChars) + '…' : text;
}

// Keep the UTF-16 budget, backing up only if the cut splits a surrogate pair.
function prefix(text: string, end: number): string {
  if (text.length <= end) return text;
  const before = text.charCodeAt(end - 1);
  const after = text.charCodeAt(end);
  const splitsPair = before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? end - 1 : end);
}
