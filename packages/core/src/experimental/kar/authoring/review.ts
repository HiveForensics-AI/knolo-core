import type { EvidenceCatalog } from './catalog.js';
import { resolveEvidenceSelector } from './catalog.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import { cegNodeId, cegRelationId } from './ids.js';
import { lintCegSource } from './lint.js';
import { compareText, type CegSourceV1 } from './model.js';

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

export function reviewCegSource(source: CegSourceV1, catalog?: EvidenceCatalog): CegReview {
  if (
    !isRecord(source) ||
    !hasOwn(source, 'format') ||
    source.format !== 'ceg-source-1' ||
    !hasOwn(source, 'concepts') ||
    !isRecord(source.concepts) ||
    !hasOwn(source, 'evidence') ||
    !isRecord(source.evidence) ||
    !hasOwn(source, 'relations') ||
    !Array.isArray(source.relations) ||
    !hasOwn(source, 'bindings') ||
    !Array.isArray(source.bindings)
  ) {
    return {
      concepts: [],
      relations: [],
      bindings: [],
      diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', '', 'CEG Source is not a ceg-source-1 object.')],
    };
  }
  const diagnostics = lintCegSource(source, catalog ? { catalog } : {});
  const nodeIds = new Map(Object.keys(source.concepts).map((name) => [name, cegNodeId(name)]));
  const texts = new Map<string, { id: string; text: string }>();
  if (catalog) {
    for (const [alias, selector] of Object.entries(source.evidence)) {
      if (!isRecord(selector)) continue;
      const resolved = resolveEvidenceSelector(selector, catalog, `evidence.${alias}`);
      if (resolved.ok) texts.set(alias, { id: resolved.id, text: resolved.text });
    }
  }
  return {
    concepts: Object.keys(source.concepts).sort(compareText).map((name) => {
      const concept = source.concepts[name];
      const label =
        isRecord(concept) && hasOwn(concept, 'label') && typeof concept.label === 'string'
          ? concept.label
          : null;
      return {
        name,
        label,
        nodeId: nodeIds.get(name) ?? cegNodeId(name),
      };
    }),
    relations: source.relations
      .filter((relation) => isRecord(relation))
      .map((relation) => {
        const from = hasOwn(relation, 'from') && typeof relation.from === 'string' ? relation.from : '';
        const type = hasOwn(relation, 'type') && typeof relation.type === 'string' ? relation.type : '';
        const to = hasOwn(relation, 'to') && typeof relation.to === 'string' ? relation.to : '';
        return {
          from,
          type,
          to,
          relationId: cegRelationId(nodeIds.get(from) ?? '', type, nodeIds.get(to) ?? ''),
        };
      }),
    bindings: source.bindings
      .filter((binding) => isRecord(binding))
      .map((binding) => {
        const concept = hasOwn(binding, 'concept') && typeof binding.concept === 'string' ? binding.concept : '';
        const evidence = hasOwn(binding, 'evidence') && typeof binding.evidence === 'string' ? binding.evidence : '';
        const resolved = texts.get(evidence);
        const rawReqs = hasOwn(binding, 'requirements') && Array.isArray(binding.requirements) ? binding.requirements : [];
        const requirements: string[] = [];
        for (let index = 0; index < rawReqs.length; index += 1) {
          if (hasOwn(rawReqs, String(index)) && typeof rawReqs[index] === 'string') {
            requirements.push(rawReqs[index]);
          }
        }
        const authority =
          hasOwn(binding, 'authority') && typeof binding.authority === 'number' ? binding.authority : null;
        const validFrom =
          hasOwn(binding, 'validFrom') && typeof binding.validFrom === 'string' ? binding.validFrom : null;
        const validUntil =
          hasOwn(binding, 'validUntil') && typeof binding.validUntil === 'string' ? binding.validUntil : null;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function renderCegReview(review: CegReview): string {
  const lines = ['CEG SOURCE REVIEW', ''];
  lines.push('CONCEPTS');
  for (const concept of review.concepts) {
    lines.push(`${concept.name}  ${concept.label ?? '(no label)'}  ${concept.nodeId}`);
  }
  lines.push('', 'RELATIONS');
  for (const relation of review.relations) {
    lines.push(`${relation.from}  ${relation.type}  ${relation.to}`);
  }
  lines.push('', 'BINDINGS');
  for (const binding of review.bindings) {
    lines.push([
      binding.concept,
      binding.evidence,
      binding.evidenceId ?? '(unresolved)',
      binding.requirements.join(', ') || '(no requirements)',
      binding.authority === null ? 'authority (none)' : `authority ${binding.authority}`,
      binding.validFrom || binding.validUntil ? `${binding.validFrom ?? ''}..${binding.validUntil ?? ''}` : 'validity (none)',
      binding.excerpt ?? '(no excerpt)',
    ].join('  |  '));
  }
  if (review.diagnostics.length > 0) {
    lines.push('', 'DIAGNOSTICS');
    for (const item of review.diagnostics) lines.push(`${item.severity}  ${item.code}  ${item.path}  ${item.message}`);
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
