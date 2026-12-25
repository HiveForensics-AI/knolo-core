import { openEvidenceCatalog } from './catalog.js';
import { CEG_SOURCE_VERSION } from './constants.js';
import {
  diagnostic,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  canonicalCegSource,
  type CegEvidenceSelector,
  type CegSourceV1,
} from './model.js';
import type { KarImageInput } from '../v5.js';
import { hasBuiltInSlot } from '../../../utils/builtin_slots.js';

/** Read the single `claims` object from a Knowledge Image. Zero or many claims objects fail closed. */
export function readImageClaimGraph(
  image: KarImageInput
): { ok: true; claim: unknown } | { ok: false; diagnostics: CegDiagnostic[] } {
  const opened = openEvidenceCatalog(image);
  if (!opened.ok) return opened;
  const claims = opened.catalog.objects.filter(
    (object) => object.kind === 'claims'
  );
  if (claims.length === 0) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'image',
          'The Knowledge Image has no claims object.'
        ),
      ],
    };
  }
  if (claims.length > 1) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_EVIDENCE_AMBIGUOUS',
          'image',
          'The Knowledge Image has more than one claims object.'
        ),
      ],
    };
  }
  const text = claims[0]?.text ?? '';
  try {
    return { ok: true, claim: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PARSE',
          'claims',
          'The claims object is not JSON.'
        ),
      ],
    };
  }
}

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;

function hasExoticBrand(value: object): boolean {
  if (hasBuiltInSlot(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !hasExoticBrand(value);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  if (!Array.isArray(value)) return null;
  const len = value.length;
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len) return null;
    if (!HAS_OWN.call(value, i)) return null;
    const item = value[i];
    if (value.length !== len) return null;
    out.push(item);
  }
  if (value.length !== len) return null;
  return out;
}

function isValidSelector(value: unknown): value is CegEvidenceSelector {
  if (!isRecord(value)) return false;
  const objectId = ownField(value, 'objectId');
  if (typeof objectId === 'string' && objectId.length > 0) return true;
  const locator = ownField(value, 'locator');
  if (typeof locator === 'string' && locator.length > 0) return true;
  const source = ownField(value, 'source');
  const namespace = ownField(value, 'namespace');
  if (
    typeof source === 'string' &&
    source.length > 0 &&
    (namespace === undefined || typeof namespace === 'string')
  ) {
    return true;
  }
  const meta = ownField(value, 'meta');
  if (isRecord(meta)) {
    for (const entry of Object.values(meta)) {
      if (typeof entry !== 'string') return false;
    }
    return true;
  }
  return false;
}

/**
 * Bootstrap importer for a Knolo ClaimGraph.
 * It copies nodes and edge predicates. It does not invent contradiction,
 * qualification, override, validity, or authority.
 */
export function importClaimGraph(
  input: unknown,
  options: { blockEvidence?: Record<string, CegEvidenceSelector> } = {}
):
  | { ok: true; source: CegSourceV1; diagnostics: CegDiagnostic[] }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [
    diagnostic(
      'info',
      'CEG_CLAIM_IMPORT_LIMITED',
      '',
      'ClaimGraph import copies structure only. It does not invent contradicts, qualifies, overrides, validity, or authority.'
    ),
  ];
  if (!isRecord(input)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          '',
          'ClaimGraph must be an object.'
        ),
      ],
    };
  }
  if (options !== undefined && !isRecord(options)) {
    return {
      ok: false,
      diagnostics: sortDiagnostics([
        ...diagnostics,
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'options',
          'ClaimGraph import options must be an object.'
        ),
      ]),
    };
  }
  let blockEvidence: Record<string, CegEvidenceSelector> | undefined;
  if (options !== undefined && HAS_OWN.call(options, 'blockEvidence')) {
    const rawBlockEvidence = options.blockEvidence;
    if (rawBlockEvidence !== undefined) {
      if (!isRecord(rawBlockEvidence)) {
        return {
          ok: false,
          diagnostics: sortDiagnostics([
            ...diagnostics,
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              'options.blockEvidence',
              'ClaimGraph blockEvidence must be an object.'
            ),
          ]),
        };
      }
      blockEvidence = rawBlockEvidence as Record<string, CegEvidenceSelector>;
    }
  }
  const version = ownField(input, 'version');
  const nodes = snapshotDenseArray(ownField(input, 'nodes'));
  const edges = snapshotDenseArray(ownField(input, 'edges'));
  if (version !== 1 || nodes === null || edges === null) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          '',
          'ClaimGraph version, nodes, or edges are missing.'
        ),
      ],
    };
  }
  const concepts: CegSourceV1['concepts'] = {};
  for (const node of nodes) {
    if (!isRecord(node)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'nodes',
          'Claim node must be an object.'
        )
      );
      continue;
    }
    const id = ownField(node, 'id');
    const label = ownField(node, 'label');
    if (typeof id !== 'string' || id.length === 0 || isReservedObjectKey(id)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          'nodes',
          'Claim node id is missing or reserved.'
        )
      );
      continue;
    }
    if (HAS_OWN.call(concepts, id)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DUPLICATE_CONCEPT',
          `concepts.${id}`,
          `Duplicate claim node "${id}".`
        )
      );
      continue;
    }
    concepts[id] = typeof label === 'string' ? { label } : {};
  }
  const relations: CegSourceV1['relations'] = [];
  const evidence: CegSourceV1['evidence'] = {};
  const bindings: CegSourceV1['bindings'] = [];
  let unmappedEvidence = 0;
  for (const edge of edges) {
    if (!isRecord(edge)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'edges',
          'Claim edge must be an object.'
        )
      );
      continue;
    }
    const from = ownField(edge, 'from');
    const p = ownField(edge, 'p');
    const to = ownField(edge, 'to');
    const rawEdgeEvidence = ownField(edge, 'evidence');
    if (
      typeof from !== 'string' ||
      from.length === 0 ||
      isReservedObjectKey(from) ||
      typeof to !== 'string' ||
      to.length === 0 ||
      isReservedObjectKey(to) ||
      typeof p !== 'string' ||
      p.length === 0
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_RELATION',
          'edges',
          'Claim edge is missing or has reserved from, p, or to.'
        )
      );
      continue;
    }
    relations.push({ from, type: p, to });
    if (Array.isArray(rawEdgeEvidence)) {
      const snappedEdgeEvidence = snapshotDenseArray(rawEdgeEvidence);
      if (snappedEdgeEvidence === null) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'edges',
            'Claim edge evidence array must be dense and immutable.'
          )
        );
        continue;
      }
      if (snappedEdgeEvidence.length > 0 && !blockEvidence)
        unmappedEvidence += 1;
      if (blockEvidence) {
        for (const block of snappedEdgeEvidence) {
          const key =
            typeof block === 'string'
              ? block
              : typeof block === 'number' && Number.isSafeInteger(block)
                ? String(block)
                : undefined;
          if (key === undefined) {
            unmappedEvidence += 1;
            continue;
          }
          const selector = HAS_OWN.call(blockEvidence, key)
            ? blockEvidence[key]
            : undefined;
          if (selector === undefined) {
            unmappedEvidence += 1;
            continue;
          }
          if (!isValidSelector(selector)) {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                `blockEvidence.${key}`,
                'ClaimGraph blockEvidence selector is invalid.'
              )
            );
            continue;
          }
          const alias = `block-${key}`;
          evidence[alias] = selector;
          bindings.push({
            concept: to,
            evidence: alias,
            requirements: [],
            provenance: 'claim-graph-block',
          });
        }
      }
    }
  }
  if (unmappedEvidence > 0) {
    diagnostics.push(
      diagnostic(
        'warning',
        'CEG_CLAIM_EVIDENCE_UNMAPPED',
        'edges',
        `${unmappedEvidence} claim edges cite block indexes that were not mapped to Knowledge Image evidence.`
      )
    );
  }
  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }
  return {
    ok: true,
    source: canonicalCegSource({
      format: CEG_SOURCE_VERSION,
      concepts,
      evidence,
      relations,
      bindings,
      requirements: [],
    }),
    diagnostics: sortDiagnostics(diagnostics),
  };
}
