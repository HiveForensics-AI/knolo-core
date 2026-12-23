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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_VALUE_OF_FNS = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwnProp(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  return hasOwnProp(record, key) ? record[key] : undefined;
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of BOXED_VALUE_OF_FNS) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

const ALLOWED_SELECTOR_KEYS = new Set([
  'objectId',
  'source',
  'namespace',
  'locator',
  'meta',
]);
const SELECTOR_STRATEGIES = ['objectId', 'source', 'locator', 'meta'] as const;

function cloneValidSelector(value: unknown): CegEvidenceSelector | null {
  if (!isRecord(value)) return null;
  const snap: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (entry !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return null;
    snap[key] = entry;
  }
  let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
  for (const strategy of SELECTOR_STRATEGIES) {
    if (hasOwnProp(snap, strategy) && snap[strategy] !== undefined) {
      if (chosen !== null) return null;
      chosen = strategy;
    }
  }
  if (chosen === null) return null;
  const hasNamespace =
    hasOwnProp(snap, 'namespace') && snap.namespace !== undefined;
  if (
    hasNamespace &&
    (chosen !== 'source' || typeof snap.namespace !== 'string')
  )
    return null;
  if (chosen === 'objectId') {
    return typeof snap.objectId === 'string' && snap.objectId.length > 0
      ? { objectId: snap.objectId }
      : null;
  }
  if (chosen === 'locator') {
    return typeof snap.locator === 'string' && snap.locator.length > 0
      ? { locator: snap.locator }
      : null;
  }
  if (chosen === 'source') {
    if (typeof snap.source !== 'string' || snap.source.length === 0)
      return null;
    return hasNamespace
      ? { source: snap.source, namespace: snap.namespace as string }
      : { source: snap.source };
  }
  if (!isRecord(snap.meta)) return null;
  const metaKeys = Object.keys(snap.meta);
  if (metaKeys.length === 0) return null;
  const meta: Record<string, string> = {};
  for (const k of metaKeys) {
    const v = snap.meta[k];
    if (typeof v !== 'string') return null;
    Object.defineProperty(meta, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return { meta };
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
  if (
    options !== undefined &&
    Object.prototype.hasOwnProperty.call(options, 'blockEvidence')
  ) {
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
  const version = ownValue(input, 'version');
  const rawNodes = ownValue(input, 'nodes');
  const rawEdges = ownValue(input, 'edges');
  if (version !== 1 || !Array.isArray(rawNodes) || !Array.isArray(rawEdges)) {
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
  for (let i = 0; i < rawNodes.length; i += 1) {
    if (!hasOwnProp(rawNodes, i)) {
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
    const node = rawNodes[i];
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
    const nodeId = ownValue(node, 'id');
    const nodeLabel = ownValue(node, 'label');
    if (
      typeof nodeId !== 'string' ||
      nodeId.length === 0 ||
      isReservedObjectKey(nodeId)
    ) {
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
    if (hasOwnProp(concepts, nodeId)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DUPLICATE_CONCEPT',
          `concepts.${nodeId}`,
          `Duplicate claim node "${nodeId}".`
        )
      );
      continue;
    }
    concepts[nodeId] =
      typeof nodeLabel === 'string' ? { label: nodeLabel } : {};
  }
  const relations: CegSourceV1['relations'] = [];
  const evidence: CegSourceV1['evidence'] = {};
  const bindings: CegSourceV1['bindings'] = [];
  let unmappedEvidence = 0;
  for (let i = 0; i < rawEdges.length; i += 1) {
    if (!hasOwnProp(rawEdges, i)) {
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
    const edge = rawEdges[i];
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
    const from = ownValue(edge, 'from');
    const pred = ownValue(edge, 'p');
    const to = ownValue(edge, 'to');
    const edgeEvidence = ownValue(edge, 'evidence');
    if (
      typeof from !== 'string' ||
      from.length === 0 ||
      isReservedObjectKey(from) ||
      typeof to !== 'string' ||
      to.length === 0 ||
      isReservedObjectKey(to) ||
      typeof pred !== 'string' ||
      pred.length === 0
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
    relations.push({ from, type: pred, to });
    if (
      Array.isArray(edgeEvidence) &&
      edgeEvidence.length > 0 &&
      !blockEvidence
    )
      unmappedEvidence += 1;
    if (blockEvidence && Array.isArray(edgeEvidence)) {
      for (let j = 0; j < edgeEvidence.length; j += 1) {
        if (!hasOwnProp(edgeEvidence, j)) {
          unmappedEvidence += 1;
          continue;
        }
        const block = edgeEvidence[j];
        const key =
          typeof block === 'string'
            ? block
            : typeof block === 'number' &&
                Number.isSafeInteger(block) &&
                !Object.is(block, -0)
              ? String(block)
              : undefined;
        if (key === undefined) {
          unmappedEvidence += 1;
          continue;
        }
        const selector = hasOwnProp(blockEvidence, key)
          ? blockEvidence[key]
          : undefined;
        if (selector === undefined) {
          unmappedEvidence += 1;
          continue;
        }
        const cloned = cloneValidSelector(selector);
        if (!cloned) {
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
        evidence[alias] = cloned;
        bindings.push({
          concept: to,
          evidence: alias,
          requirements: [],
          provenance: 'claim-graph-block',
        });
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
