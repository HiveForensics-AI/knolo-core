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

const HAS_OWN = Object.prototype.hasOwnProperty;

export function validateMemoryLabels(
  labels?: string | readonly string[] | null
): string[] {
  if (labels === undefined || labels === null) return [];

  if (typeof labels === 'string') {
    const normalized = normalizeMemoryLabel(labels);
    return normalized ? [normalized] : [];
  }

  if (!Array.isArray(labels)) {
    throw new Error('Memory labels must be a string or an array of strings.');
  }

  const len = labels.length;
  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < len; i += 1) {
    if (labels.length !== len) {
      throw new Error('Memory labels array length changed during validation.');
    }
    if (!HAS_OWN.call(labels, i)) {
      throw new Error('Memory labels must not contain sparse holes.');
    }
    const label = labels[i];
    if (labels.length !== len) {
      throw new Error('Memory labels array length changed during validation.');
    }
    if (typeof label !== 'string') {
      throw new Error('Memory labels must be strings.');
    }
    const normalized = normalizeMemoryLabel(label);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }

  if (labels.length !== len) {
    throw new Error('Memory labels array length changed during validation.');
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

  const filterSet = new Set(filters);
  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i];
    if (filterSet.has(label)) return true;
    let dot = label.lastIndexOf('.');
    while (dot > 0) {
      if (filterSet.has(label.slice(0, dot))) return true;
      dot = label.lastIndexOf('.', dot - 1);
    }
  }
  return false;
}

export function normalizeMemoryLabelTokens(label: string): string[] {
  return normalizeMemoryLabel(label)
    .split('.')
    .map((part) => normalize(part).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
