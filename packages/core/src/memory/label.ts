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

  if (typeof labels !== 'string' && !Array.isArray(labels)) {
    throw new Error('Memory labels must be a string or an array of strings.');
  }
  const values: readonly unknown[] =
    typeof labels === 'string' ? [labels] : labels;
  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < values.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(values, i)) {
      throw new Error('Memory labels must be strings.');
    }
    const label = values[i];
    if (typeof label !== 'string') {
      throw new Error('Memory labels must be strings.');
    }
    const normalized = normalizeMemoryLabel(label);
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
