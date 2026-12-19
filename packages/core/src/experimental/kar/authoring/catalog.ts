import type { KnowledgeObjectV1 } from '../../../knowledge_image_v5.js';
import {
  projectKnowledgeImage,
  openKarImage,
  type KarImageInput,
} from '../v5.js';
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

export function openEvidenceCatalog(
  image: KarImageInput
):
  | { ok: true; catalog: EvidenceCatalog }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  try {
    const mounted = openKarImage(image);
    const projected = projectKnowledgeImage(mounted);
    const objects = mounted.objects.map((object) =>
      toEvidenceObject(object, projected.objects.get(object.id)?.text ?? '')
    );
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
    const message =
      error instanceof KarError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Image rejected.';
    const code = error instanceof KarError ? error.code : 'KAR_IMAGE_REJECTED';
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          code === 'KAR_IMAGE_REJECTED' ? 'CEG_IMAGE_REJECTED' : code,
          'image',
          message
        ),
      ],
    };
  }
}

type NormalizedSelector =
  | { strategy: 'objectId'; objectId: string }
  | { strategy: 'locator'; locator: string }
  | { strategy: 'source'; source: string; namespace?: string }
  | { strategy: 'meta'; entries: Array<[string, string]> };

function normalizeSelector(selector: unknown): NormalizedSelector | null {
  if (!isPlainRecord(selector)) return null;
  const snapshot: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(selector)) {
    const value = selector[key];
    if (value !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return null;
    snapshot[key] = value;
  }
  let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
  for (const strategy of SELECTOR_STRATEGIES) {
    if (hasOwn(snapshot, strategy) && snapshot[strategy] !== undefined) {
      if (chosen !== null) return null;
      chosen = strategy;
    }
  }
  if (chosen === null) return null;
  const hasNamespace =
    hasOwn(snapshot, 'namespace') && snapshot.namespace !== undefined;
  if (
    hasNamespace &&
    (chosen !== 'source' || typeof snapshot.namespace !== 'string')
  )
    return null;

  if (chosen === 'objectId') {
    return typeof snapshot.objectId === 'string'
      ? { strategy: 'objectId', objectId: snapshot.objectId }
      : null;
  }
  if (chosen === 'locator') {
    return typeof snapshot.locator === 'string'
      ? { strategy: 'locator', locator: snapshot.locator }
      : null;
  }
  if (chosen === 'source') {
    if (typeof snapshot.source !== 'string') return null;
    return hasNamespace
      ? {
          strategy: 'source',
          source: snapshot.source,
          namespace: snapshot.namespace as string,
        }
      : { strategy: 'source', source: snapshot.source };
  }
  if (!isPlainRecord(snapshot.meta)) return null;
  const metaRecord = snapshot.meta;
  const keys = Object.keys(metaRecord);
  if (keys.length === 0) return null;
  const entries: Array<[string, string]> = [];
  for (const key of keys) {
    const value = metaRecord[key];
    if (typeof value !== 'string') return null;
    entries.push([key, value]);
  }
  return { strategy: 'meta', entries };
}

export function resolveEvidenceSelector(
  selector: CegEvidenceSelector,
  catalog: EvidenceCatalog,
  path: string
):
  | { ok: true; id: string; text: string }
  | { ok: false; diagnostic: CegDiagnostic } {
  const normalized = normalizeSelector(selector);
  if (
    !normalized ||
    !isPlainRecord(catalog) ||
    !hasOwn(catalog, 'objects') ||
    !Array.isArray(catalog.objects)
  ) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'No Knowledge Image object matches this evidence selector.'
      ),
    };
  }
  const rawObjects = catalog.objects;
  const matches: Array<{ id: string; text: string }> = [];
  for (let i = 0; i < rawObjects.length; i += 1) {
    if (!hasOwn(rawObjects, i)) continue;
    const matched = matchEvidenceObject(normalized, rawObjects[i]);
    if (matched) matches.push(matched);
  }
  if (matches.length === 0) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'No Knowledge Image object matches this evidence selector.'
      ),
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_AMBIGUOUS',
        path,
        `Evidence selector matches ${matches.length} objects. Name an objectId.`
      ),
    };
  }
  return { ok: true, id: matches[0].id, text: matches[0].text };
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const ALLOWED_SELECTOR_KEYS = new Set([
  'objectId',
  'source',
  'namespace',
  'locator',
  'meta',
]);
const SELECTOR_STRATEGIES = ['objectId', 'source', 'locator', 'meta'] as const;

function matchEvidenceObject(
  selector: NormalizedSelector,
  object: unknown
): { id: string; text: string } | null {
  if (!isPlainRecord(object)) return null;
  const id = hasOwn(object, 'id') ? object.id : undefined;
  const text = hasOwn(object, 'text') ? object.text : undefined;
  if (typeof id !== 'string' || typeof text !== 'string') return null;

  if (selector.strategy === 'objectId') {
    return id === selector.objectId ? { id, text } : null;
  }
  if (selector.strategy === 'locator') {
    const locator = hasOwn(object, 'locator') ? object.locator : undefined;
    return locator === selector.locator ? { id, text } : null;
  }
  if (selector.strategy === 'source') {
    const source = hasOwn(object, 'source') ? object.source : undefined;
    if (source !== selector.source) return null;
    if (selector.namespace !== undefined) {
      const namespace = hasOwn(object, 'namespace')
        ? object.namespace
        : undefined;
      if (namespace !== selector.namespace) return null;
    }
    return { id, text };
  }
  const objectMeta = hasOwn(object, 'meta') ? object.meta : undefined;
  if (!isPlainRecord(objectMeta)) return null;
  for (const [key, value] of selector.entries) {
    if (key === 'kind') {
      const kind = hasOwn(object, 'kind') ? object.kind : undefined;
      if (kind !== value) return null;
      continue;
    }
    if (!hasOwn(objectMeta, key) || objectMeta[key] !== value) return null;
  }
  return { id, text };
}

function toEvidenceObject(
  object: KnowledgeObjectV1,
  text: string
): EvidenceObject {
  const meta: Record<string, string> = {};
  for (const [key, value] of Object.entries(object.meta)) {
    if (typeof value === 'string') {
      Object.defineProperty(meta, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  const row: EvidenceObject = { id: object.id, kind: object.kind, meta, text };
  if (
    hasOwn(object.meta, 'source') &&
    typeof object.meta.source === 'string' &&
    object.meta.source.length > 0
  )
    row.source = object.meta.source;
  if (
    hasOwn(object.meta, 'namespace') &&
    typeof object.meta.namespace === 'string' &&
    object.meta.namespace.length > 0
  )
    row.namespace = object.meta.namespace;
  if (
    hasOwn(object.meta, 'locator') &&
    typeof object.meta.locator === 'string' &&
    object.meta.locator.length > 0
  )
    row.locator = object.meta.locator;
  return row;
}
