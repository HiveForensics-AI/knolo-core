import type { EvidenceCatalog, EvidenceObject } from './catalog.js';
import { resolveEvidenceSelector } from './catalog.js';
import { diagnostic, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import { cegNodeId, cegRelationId } from './ids.js';
import { lintCegSource } from './lint.js';
import { compareText, type CegEvidenceSelector, type CegSourceV1 } from './model.js';

export type CegReview = {
  concepts: Array<{ name: string; label: string | null; nodeId: string }>;
  relations: Array<{ from: string; type: string; to: string; relationId: string }>;
  bindings: Array<{
    concept: string;
    evidence: string;
    evidenceId: string | null;
    excerpt: string | null;
    requirements: string[];
    authority: number | null;
    validFrom: string | null;
    validUntil: string | null;
  }>;
  diagnostics: CegDiagnostic[];
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isSafeAuthority(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0);
}

function snapshotPlainShallow(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    out[key] = record[key];
  }
  return out;
}

function snapshotCatalog(catalog: unknown): EvidenceCatalog | null {
  if (!isPlainRecord(catalog)) return null;
  const rawObjects = ownField(catalog, 'objects');
  if (!Array.isArray(rawObjects)) return null;
  const objects: EvidenceObject[] = [];
  for (let i = 0; i < rawObjects.length; i += 1) {
    if (!hasOwn(rawObjects, i)) return null;
    const raw = rawObjects[i];
    if (!isPlainRecord(raw)) return null;
    const id = ownField(raw, 'id');
    const text = ownField(raw, 'text');
    const kind = ownField(raw, 'kind');
    const source = ownField(raw, 'source');
    const namespace = ownField(raw, 'namespace');
    const locator = ownField(raw, 'locator');
    const rawMeta = ownField(raw, 'meta');
    if (typeof id !== 'string' || typeof text !== 'string') return null;
    if (kind !== undefined && typeof kind !== 'string') return null;
    if (source !== undefined && typeof source !== 'string') return null;
    if (namespace !== undefined && typeof namespace !== 'string') return null;
    if (locator !== undefined && typeof locator !== 'string') return null;
    const meta: Record<string, string> = {};
    if (rawMeta !== undefined) {
      if (!isPlainRecord(rawMeta)) return null;
      for (const k of Object.keys(rawMeta)) {
        const v = rawMeta[k];
        if (typeof v === 'string') meta[k] = v;
      }
    }
    objects.push({
      id,
      kind: typeof kind === 'string' ? kind : '',
      ...(source !== undefined ? { source } : {}),
      ...(namespace !== undefined ? { namespace } : {}),
      ...(locator !== undefined ? { locator } : {}),
      meta,
      text,
    });
  }
  const stateRoot = ownField(catalog, 'stateRoot');
  const objectRoot = ownField(catalog, 'objectRoot');
  const commitDigest = ownField(catalog, 'commitDigest');
  const knowledgeRoot = ownField(catalog, 'knowledgeRoot');
  return {
    objects,
    stateRoot: typeof stateRoot === 'string' ? stateRoot : '',
    objectRoot: typeof objectRoot === 'string' ? objectRoot : '',
    commitDigest: typeof commitDigest === 'string' ? commitDigest : '',
    knowledgeRoot: typeof knowledgeRoot === 'string' ? knowledgeRoot : '',
  };
}

export function reviewCegSource(source: CegSourceV1, catalog?: EvidenceCatalog): CegReview {
  if (!isPlainRecord(source)) {
    return {
      concepts: [],
      relations: [],
      bindings: [],
      diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', '', 'CEG Source is not a ceg-source-1 object.')],
    };
  }
  const format = ownField(source, 'format');
  const rawConcepts = ownField(source, 'concepts');
  const rawEvidence = ownField(source, 'evidence');
  const rawRelations = ownField(source, 'relations');
  const rawBindings = ownField(source, 'bindings');
  if (
    format !== 'ceg-source-1' ||
    !isPlainRecord(rawConcepts) ||
    !isPlainRecord(rawEvidence) ||
    !Array.isArray(rawRelations) ||
    !Array.isArray(rawBindings)
  ) {
    return {
      concepts: [],
      relations: [],
      bindings: [],
      diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', '', 'CEG Source is not a ceg-source-1 object.')],
    };
  }

  const extraDiagnostics: CegDiagnostic[] = [];

  // Single-pass snapshots for concepts, evidence, relations, bindings, and requirements.
  const conceptsSnapshot: CegSourceV1['concepts'] = {};
  const conceptLabels = new Map<string, string | null>();
  const nodeIds = new Map<string, string>();
  for (const name of Object.keys(rawConcepts)) {
    const rawConcept = rawConcepts[name];
    if (name.length === 0) {
      extraDiagnostics.push(
        diagnostic('error', 'CEG_INVALID_IDENTIFIER', 'concepts', 'Concept name must be a non-empty string.'),
      );
      conceptLabels.set(
        name,
        isPlainRecord(rawConcept) && hasOwn(rawConcept, 'label') && typeof rawConcept.label === 'string'
          ? rawConcept.label
          : null,
      );
      continue;
    }
    const label =
      isPlainRecord(rawConcept) && hasOwn(rawConcept, 'label') && typeof rawConcept.label === 'string'
        ? rawConcept.label
        : null;
    conceptLabels.set(name, label);
    conceptsSnapshot[name] = label !== null ? { label } : {};
    nodeIds.set(name, cegNodeId(name));
  }

  const evidenceSnapshot: Record<string, CegEvidenceSelector> = {};
  for (const alias of Object.keys(rawEvidence)) {
    const rawSelector = rawEvidence[alias];
    if (isPlainRecord(rawSelector)) {
      const cloned: Record<string, unknown> = snapshotPlainShallow(rawSelector);
      if (isPlainRecord(cloned.meta)) {
        cloned.meta = snapshotPlainShallow(cloned.meta);
      }
      evidenceSnapshot[alias] = cloned as CegEvidenceSelector;
    } else {
      evidenceSnapshot[alias] = rawSelector as CegEvidenceSelector;
    }
  }

  const relationsSnapshot: unknown[] = [];
  for (let i = 0; i < rawRelations.length; i += 1) {
    if (!hasOwn(rawRelations, i)) {
      relationsSnapshot.push(undefined);
    } else {
      const rel = rawRelations[i];
      relationsSnapshot.push(isPlainRecord(rel) ? snapshotPlainShallow(rel) : rel);
    }
  }

  const bindingsSnapshot: unknown[] = [];
  for (let i = 0; i < rawBindings.length; i += 1) {
    if (!hasOwn(rawBindings, i)) {
      bindingsSnapshot.push(undefined);
    } else {
      const rawBinding = rawBindings[i];
      if (!isPlainRecord(rawBinding)) {
        bindingsSnapshot.push(rawBinding);
      } else {
        const cloned = snapshotPlainShallow(rawBinding);
        if (Array.isArray(cloned.requirements)) {
          const reqs: unknown[] = [];
          for (let j = 0; j < cloned.requirements.length; j += 1) {
            if (hasOwn(cloned.requirements, j)) {
              reqs.push(cloned.requirements[j]);
            }
          }
          cloned.requirements = reqs;
        }
        bindingsSnapshot.push(cloned);
      }
    }
  }

  let requirementsSnapshot: string[] | undefined;
  if (hasOwn(source, 'requirements')) {
    const rawRequirements = source.requirements;
    if (rawRequirements !== undefined) {
      if (!Array.isArray(rawRequirements)) {
        extraDiagnostics.push(
          diagnostic('error', 'CEG_SOURCE_INVALID', 'requirements', 'Source requirements must be an array of strings.'),
        );
        requirementsSnapshot = [];
      } else {
        const reqs: string[] = [];
        let malformedReq = false;
        for (let i = 0; i < rawRequirements.length; i += 1) {
          if (!hasOwn(rawRequirements, i)) {
            malformedReq = true;
            continue;
          }
          const item = rawRequirements[i];
          if (typeof item !== 'string') {
            malformedReq = true;
            continue;
          }
          reqs.push(item);
        }
        if (malformedReq) {
          extraDiagnostics.push(
            diagnostic('error', 'CEG_SOURCE_INVALID', 'requirements', 'Source requirements must be a dense array of strings.'),
          );
        }
        requirementsSnapshot = reqs;
      }
    }
  }

  let validCatalog: EvidenceCatalog | undefined;
  if (catalog !== undefined) {
    const snapCatalog = snapshotCatalog(catalog);
    if (!snapCatalog) {
      extraDiagnostics.push(
        diagnostic('error', 'CEG_IMAGE_REJECTED', 'catalog', 'Evidence catalog is malformed.'),
      );
    } else {
      validCatalog = snapCatalog;
    }
  }

  const sanitizedSource: CegSourceV1 = {
    format: 'ceg-source-1',
    concepts: conceptsSnapshot,
    evidence: evidenceSnapshot,
    relations: relationsSnapshot as CegSourceV1['relations'],
    bindings: bindingsSnapshot as CegSourceV1['bindings'],
    requirements: requirementsSnapshot ?? [],
  };

  const lintDiagnostics = lintCegSource(sanitizedSource, validCatalog ? { catalog: validCatalog } : {});
  const diagnostics = sortDiagnostics([...extraDiagnostics, ...lintDiagnostics]);

  const texts = new Map<string, { id: string; text: string }>();
  if (validCatalog) {
    for (const alias of Object.keys(evidenceSnapshot)) {
      const selector = evidenceSnapshot[alias];
      if (!isPlainRecord(selector)) continue;
      const resolved = resolveEvidenceSelector(selector, validCatalog, `evidence.${alias}`);
      if (resolved.ok) texts.set(alias, { id: resolved.id, text: resolved.text });
    }
  }

  return {
    concepts: [...conceptLabels.keys()].sort(compareText).map((name) => ({
      name,
      label: conceptLabels.get(name) ?? null,
      nodeId: nodeIds.get(name) ?? '',
    })),
    relations: relationsSnapshot
      .filter((relation): relation is Record<string, unknown> => isPlainRecord(relation))
      .map((relation) => {
        const from = typeof relation.from === 'string' ? relation.from : '';
        const type = typeof relation.type === 'string' ? relation.type : '';
        const to = typeof relation.to === 'string' ? relation.to : '';
        return {
          from,
          type,
          to,
          relationId: cegRelationId(nodeIds.get(from) ?? '', type, nodeIds.get(to) ?? ''),
        };
      }),
    bindings: bindingsSnapshot
      .filter((binding): binding is Record<string, unknown> => isPlainRecord(binding))
      .map((binding) => {
        const concept = typeof binding.concept === 'string' ? binding.concept : '';
        const evidence = typeof binding.evidence === 'string' ? binding.evidence : '';
        const resolved = texts.get(evidence);
        const rawReqs = Array.isArray(binding.requirements) ? binding.requirements : [];
        const requirements: string[] = [];
        for (let index = 0; index < rawReqs.length; index += 1) {
          if (hasOwn(rawReqs, index) && typeof rawReqs[index] === 'string') {
            requirements.push(rawReqs[index]);
          }
        }
        const rawAuthority = hasOwn(binding, 'authority') ? binding.authority : undefined;
        const authority = isSafeAuthority(rawAuthority) ? rawAuthority : null;
        const validFrom = typeof binding.validFrom === 'string' ? binding.validFrom : null;
        const validUntil = typeof binding.validUntil === 'string' ? binding.validUntil : null;
        return {
          concept,
          evidence,
          evidenceId: resolved?.id ?? null,
          excerpt: resolved ? excerpt(resolved.text) : null,
          requirements,
          authority,
          validFrom,
          validUntil,
        };
      }),
    diagnostics,
  };
}

export function renderCegReview(review: CegReview): string {
  if (!isPlainRecord(review)) {
    return 'CEG SOURCE REVIEW\ninvalid review';
  }
  const rawConcepts = ownField(review, 'concepts');
  const rawRelations = ownField(review, 'relations');
  const rawBindings = ownField(review, 'bindings');
  const rawDiagnostics = ownField(review, 'diagnostics');
  if (
    !Array.isArray(rawConcepts) ||
    !Array.isArray(rawRelations) ||
    !Array.isArray(rawBindings) ||
    !Array.isArray(rawDiagnostics)
  ) {
    return 'CEG SOURCE REVIEW\ninvalid review';
  }

  const lines = ['CEG SOURCE REVIEW', ''];
  lines.push('CONCEPTS');
  for (let i = 0; i < rawConcepts.length; i += 1) {
    if (!hasOwn(rawConcepts, i)) continue;
    const concept = rawConcepts[i];
    if (!isPlainRecord(concept)) continue;
    const name = typeof ownField(concept, 'name') === 'string' ? (concept.name as string) : '';
    const label = typeof ownField(concept, 'label') === 'string' ? (concept.label as string) : null;
    const nodeId = typeof ownField(concept, 'nodeId') === 'string' ? (concept.nodeId as string) : '';
    lines.push(`${name}  ${label ?? '(no label)'}  ${nodeId}`);
  }
  lines.push('', 'RELATIONS');
  for (let i = 0; i < rawRelations.length; i += 1) {
    if (!hasOwn(rawRelations, i)) continue;
    const relation = rawRelations[i];
    if (!isPlainRecord(relation)) continue;
    const from = typeof ownField(relation, 'from') === 'string' ? (relation.from as string) : '';
    const type = typeof ownField(relation, 'type') === 'string' ? (relation.type as string) : '';
    const to = typeof ownField(relation, 'to') === 'string' ? (relation.to as string) : '';
    lines.push(`${from}  ${type}  ${to}`);
  }
  lines.push('', 'BINDINGS');
  for (let i = 0; i < rawBindings.length; i += 1) {
    if (!hasOwn(rawBindings, i)) continue;
    const binding = rawBindings[i];
    if (!isPlainRecord(binding)) continue;
    const concept = typeof ownField(binding, 'concept') === 'string' ? (binding.concept as string) : '';
    const evidence = typeof ownField(binding, 'evidence') === 'string' ? (binding.evidence as string) : '';
    const evidenceId = typeof ownField(binding, 'evidenceId') === 'string' ? (binding.evidenceId as string) : null;
    const rawReqs = ownField(binding, 'requirements');
    const reqs: string[] = [];
    if (Array.isArray(rawReqs)) {
      for (let j = 0; j < rawReqs.length; j += 1) {
        if (hasOwn(rawReqs, j) && typeof rawReqs[j] === 'string') reqs.push(rawReqs[j]);
      }
    }
    const rawAuth = ownField(binding, 'authority');
    const authority = isSafeAuthority(rawAuth) ? rawAuth : null;
    const validFrom = typeof ownField(binding, 'validFrom') === 'string' ? (binding.validFrom as string) : null;
    const validUntil = typeof ownField(binding, 'validUntil') === 'string' ? (binding.validUntil as string) : null;
    const bindingExcerpt = typeof ownField(binding, 'excerpt') === 'string' ? (binding.excerpt as string) : null;
    lines.push([
      concept,
      evidence,
      evidenceId ?? '(unresolved)',
      reqs.join(', ') || '(no requirements)',
      authority === null ? 'authority (none)' : `authority ${authority}`,
      validFrom || validUntil ? `${validFrom ?? ''}..${validUntil ?? ''}` : 'validity (none)',
      bindingExcerpt ?? '(no excerpt)',
    ].join('  |  '));
  }
  const validDiagnostics: Array<{ severity: string; code: string; path: string; message: string }> = [];
  for (let i = 0; i < rawDiagnostics.length; i += 1) {
    if (!hasOwn(rawDiagnostics, i)) continue;
    const item = rawDiagnostics[i];
    if (!isPlainRecord(item)) continue;
    validDiagnostics.push({
      severity: typeof ownField(item, 'severity') === 'string' ? (item.severity as string) : '',
      code: typeof ownField(item, 'code') === 'string' ? (item.code as string) : '',
      path: typeof ownField(item, 'path') === 'string' ? (item.path as string) : '',
      message: typeof ownField(item, 'message') === 'string' ? (item.message as string) : '',
    });
  }
  if (validDiagnostics.length > 0) {
    lines.push('', 'DIAGNOSTICS');
    for (const item of validDiagnostics) {
      lines.push(`${item.severity}  ${item.code}  ${item.path}  ${item.message}`);
    }
  }
  return lines.join('\n');
}

const EXCERPT_LIMIT = 160;

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= EXCERPT_LIMIT) return flat;
  // Back up one unit when the cut would split a surrogate pair.
  const split =
    isHighSurrogate(flat.charCodeAt(EXCERPT_LIMIT - 1)) &&
    isLowSurrogate(flat.charCodeAt(EXCERPT_LIMIT));
  return flat.slice(0, split ? EXCERPT_LIMIT - 1 : EXCERPT_LIMIT);
}

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}
