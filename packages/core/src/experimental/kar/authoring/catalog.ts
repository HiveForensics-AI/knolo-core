import type { KnowledgeObjectV1 } from '../../../knowledge_image_v5.js';
import { projectKnowledgeImage, openKarImage, type KarImageInput } from '../v5.js';
import { KarError } from '../types.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import type { CegEvidenceSelector } from './model.js';

export type EvidenceObject = {
  id: string;
  kind: string;
  source?: string;
  namespace?: string;
  locator?: string;
  meta: Record<string, string>;
  text: string;
};

export type EvidenceCatalog = {
  objects: EvidenceObject[];
  stateRoot: string;
  objectRoot: string;
  commitDigest: string;
  knowledgeRoot: string;
};

export function openEvidenceCatalog(image: KarImageInput): { ok: true; catalog: EvidenceCatalog } | { ok: false; diagnostics: CegDiagnostic[] } {
  try {
    const mounted = openKarImage(image);
    const projected = projectKnowledgeImage(mounted);
    const objects = mounted.objects.map((object) => toEvidenceObject(object, projected.objects.get(object.id)?.text ?? ''));
    return {
      ok: true,
      catalog: {
        objects,
        stateRoot: projected.stateRoot,
        objectRoot: projected.objectRoot,
        commitDigest: projected.commitDigest,
        knowledgeRoot: projected.knowledgeRoot,
      },
    };
  } catch (error) {
    const message = error instanceof KarError ? error.message : error instanceof Error ? error.message : 'Image rejected.';
    const code = error instanceof KarError ? error.code : 'KAR_IMAGE_REJECTED';
    return { ok: false, diagnostics: [diagnostic('error', code === 'KAR_IMAGE_REJECTED' ? 'CEG_IMAGE_REJECTED' : code, 'image', message)] };
  }
}

export function resolveEvidenceSelector(
  selector: CegEvidenceSelector,
  catalog: EvidenceCatalog,
  path: string,
): { ok: true; id: string; text: string } | { ok: false; diagnostic: CegDiagnostic } {
  if (!isPlainRecord(catalog) || !hasOwn(catalog, 'objects') || !Array.isArray(catalog.objects)) {
    return {
      ok: false,
      diagnostic: diagnostic('error', 'CEG_EVIDENCE_NOT_FOUND', path, 'No Knowledge Image object matches this evidence selector.'),
    };
  }
  const matches = catalog.objects.filter((object) => selectorMatches(selector, object));
  if (matches.length === 0) {
    return {
      ok: false,
      diagnostic: diagnostic('error', 'CEG_EVIDENCE_NOT_FOUND', path, 'No Knowledge Image object matches this evidence selector.'),
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      diagnostic: diagnostic('error', 'CEG_EVIDENCE_AMBIGUOUS', path, `Evidence selector matches ${matches.length} objects. Name an objectId.`),
    };
  }
  const match = matches[0];
  if (!match || !isPlainRecord(match) || typeof match.id !== 'string' || typeof match.text !== 'string') {
    return { ok: false, diagnostic: diagnostic('error', 'CEG_EVIDENCE_NOT_FOUND', path, 'No Knowledge Image object matches this evidence selector.') };
  }
  return { ok: true, id: match.id, text: match.text };
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const ALLOWED_SELECTOR_KEYS = new Set(['objectId', 'source', 'namespace', 'locator', 'meta']);
const SELECTOR_STRATEGIES = ['objectId', 'source', 'locator', 'meta'] as const;

function selectorMatches(selector: CegEvidenceSelector, object: EvidenceObject): boolean {
  if (!isPlainRecord(selector) || !isPlainRecord(object)) return false;
  const record = selector as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (record[key] !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return false;
  }
  let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
  for (const strategy of SELECTOR_STRATEGIES) {
    if (hasOwn(record, strategy) && record[strategy] !== undefined) {
      if (chosen !== null) return false;
      chosen = strategy;
    }
  }
  if (chosen === null) return false;
  const hasNamespace = hasOwn(record, 'namespace') && record.namespace !== undefined;
  if (hasNamespace && (chosen !== 'source' || typeof record.namespace !== 'string')) return false;

  if (chosen === 'objectId') return typeof record.objectId === 'string' && object.id === record.objectId;
  if (chosen === 'locator') return typeof record.locator === 'string' && object.locator === record.locator;
  if (chosen === 'source') {
    if (typeof record.source !== 'string' || object.source !== record.source) return false;
    if (hasNamespace && object.namespace !== record.namespace) return false;
    return true;
  }
  if (!isPlainRecord(record.meta) || !isPlainRecord(object.meta)) return false;
  const entries = Object.entries(record.meta);
  if (entries.length === 0) return false;
  for (const [key, value] of entries) {
    if (typeof value !== 'string') return false;
    if (key === 'kind') {
      if (object.kind !== value) return false;
      continue;
    }
    if (!hasOwn(object.meta, key) || object.meta[key] !== value) return false;
  }
  return true;
}

function toEvidenceObject(object: KnowledgeObjectV1, text: string): EvidenceObject {
  const meta: Record<string, string> = {};
  for (const [key, value] of Object.entries(object.meta)) {
    if (typeof value === 'string') {
      Object.defineProperty(meta, key, { value, enumerable: true, writable: true, configurable: true });
    }
  }
  const row: EvidenceObject = { id: object.id, kind: object.kind, meta, text };
  if (hasOwn(object.meta, 'source') && typeof object.meta.source === 'string' && object.meta.source.length > 0) row.source = object.meta.source;
  if (hasOwn(object.meta, 'namespace') && typeof object.meta.namespace === 'string' && object.meta.namespace.length > 0) row.namespace = object.meta.namespace;
  if (hasOwn(object.meta, 'locator') && typeof object.meta.locator === 'string' && object.meta.locator.length > 0) row.locator = object.meta.locator;
  return row;
}
