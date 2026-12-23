import { normalize } from '../tokenize.js';

export function normalizeMemoryLabel(label: string): string {
  if (typeof label !== 'string') return '';

  const lowered = label
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .trim();
  if (!lowered) return '';

  const dotted = lowered
    .replace(/\s+/g, '.')
    .replace(/[\u2010-\u2015/\\:;|>]+/gu, '.')
    .replace(/[^\p{L}\p{N}._-]+/gu, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.|\.$/g, '');

  return dotted
    .split('.')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .join('.');
}

// Order by UTF-16 code units, the same order as Array.prototype.sort() with no
// comparator. localeCompare() depends on the host's ICU locale, which would let
// the same input produce different results on different machines.
function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function validateMemoryLabels(
  labels?: string | readonly string[] | null
): string[] {
  if (labels === undefined || labels === null) return [];

  let values: string[];
  if (typeof labels === 'string') {
    values = [labels];
  } else {
    let isArr = false;
    try {
      isArr = Array.isArray(labels);
    } catch {
      isArr = false;
    }
    if (!isArr) {
      throw new Error('Memory labels must be a string or an array of strings.');
    }
    values = [];
    let len: number;
    try {
      len = labels.length;
    } catch {
      throw new Error('Memory labels must be a string or an array of strings.');
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw new Error('Memory labels must be a string or an array of strings.');
    }
    for (let i = 0; i < len; i += 1) {
      let hasItem = false;
      let item: unknown;
      let currentLen: number;
      try {
        currentLen = labels.length;
        hasItem = Object.prototype.hasOwnProperty.call(labels, i);
        item = hasItem ? labels[i] : undefined;
      } catch {
        throw new Error('Memory labels must be strings.');
      }
      if (currentLen !== len || !hasItem || typeof item !== 'string') {
        throw new Error('Memory labels must be strings.');
      }
      values.push(item);
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < values.length; i += 1) {
    const normalized = normalizeMemoryLabel(values[i]);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }

  out.sort(compareCodeUnits);
  return out;
}

export function matchesMemoryLabels(
  memoryLabels?: string[] | string | null,
  requestedLabels?: string | readonly string[] | null
): boolean {
  const filters = validateMemoryLabels(requestedLabels);
  if (filters.length === 0) return true;

  const labels = validateMemoryLabels(memoryLabels);
  if (labels.length === 0) return false;

  return filters.some((filter) =>
    labels.some((label) => label === filter || label.startsWith(`${filter}.`))
  );
}

export function normalizeMemoryLabelTokens(label: string): string[] {
  return normalizeMemoryLabel(label)
    .split('.')
    .map((part) => normalize(part).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
