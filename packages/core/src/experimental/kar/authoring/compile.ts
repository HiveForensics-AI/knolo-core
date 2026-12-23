import { canonicalize, digest } from '../canonicalize.js';
import { prepareGraph, semanticRootOf } from '../graph.js';
import type {
  EvidenceBinding,
  Graph,
  KarSidecarV1,
  Relation,
} from '../types.js';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
  type EvidenceCatalog,
} from './catalog.js';
import {
  CEG_BUILD_FORMAT,
  CEG_COMPILER_ID,
  CEG_COMPILER_PRODUCER,
  CEG_SOURCE_VERSION,
  resolveLimits,
  type CegLimits,
} from './constants.js';
import {
  diagnostic,
  hasErrors,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import { cegBindingId, cegNodeId, cegRelationId } from './ids.js';
import { lintCegSource } from './lint.js';
import { compareText, interpretCegSource, type CegSourceV1 } from './model.js';
import type { KarImageInput } from '../v5.js';

export type CegBuildRecord = {
  format: typeof CEG_BUILD_FORMAT;
  identity: {
    compiler: {
      id: typeof CEG_COMPILER_ID;
      version: typeof CEG_SOURCE_VERSION;
    };
    configRoot: string;
    sourceRoot: string;
    image: {
      stateRoot: string;
      objectRoot: string;
      commitDigest: string;
      knowledgeRoot: string;
    };
    semanticRoot: string;
    sidecarDigest: string;
  };
};

export type CegCompilation =
  | {
      ok: true;
      sidecar: KarSidecarV1;
      bytes: string;
      diagnostics: CegDiagnostic[];
      buildInfo: CegBuildRecord;
      semanticRoot: string;
    }
  | {
      ok: false;
      diagnostics: CegDiagnostic[];
    };

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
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
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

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
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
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
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function snapshotCatalog(raw: unknown): EvidenceCatalog | null {
  if (!isPlainRecord(raw)) return null;
  try {
    const stateRoot = readOwnField(raw, 'stateRoot');
    const objectRoot = readOwnField(raw, 'objectRoot');
    const commitDigest = readOwnField(raw, 'commitDigest');
    const knowledgeRoot = readOwnField(raw, 'knowledgeRoot');
    const rawObjects = readOwnField(raw, 'objects');
    if (
      typeof stateRoot !== 'string' ||
      stateRoot.length === 0 ||
      typeof objectRoot !== 'string' ||
      objectRoot.length === 0 ||
      typeof commitDigest !== 'string' ||
      commitDigest.length === 0 ||
      typeof knowledgeRoot !== 'string' ||
      knowledgeRoot.length === 0
    ) {
      return null;
    }
    if (!ARRAY_IS_ARRAY(rawObjects)) return null;
    const len = rawObjects.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    if (Object.keys(rawObjects).length < len) return null;
    const objects: EvidenceCatalog['objects'] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, rawObjects, [i])) return null;
      const entry = rawObjects[i];
      if (rawObjects.length !== len) return null;
      if (!isPlainRecord(entry)) return null;
      objects.push(entry as EvidenceCatalog['objects'][number]);
    }
    return {
      stateRoot,
      objectRoot,
      commitDigest,
      knowledgeRoot,
      objects,
    };
  } catch {
    return null;
  }
}

export function compileCegSource(input: {
  source: CegSourceV1;
  image: KarImageInput;
  plan?: unknown;
  limits?: Partial<CegLimits>;
  catalog?: EvidenceCatalog;
}): CegCompilation {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'input',
          'Compile input must be a plain object.'
        ),
      ],
    };
  }
  let rawLimits: unknown;
  let rawSource: unknown;
  let rawImage: unknown;
  let rawPlan: unknown;
  let rawCatalog: unknown;
  try {
    rawLimits = readOwnField(input, 'limits');
    rawSource = readOwnField(input, 'source');
    rawImage = readOwnField(input, 'image');
    rawPlan = readOwnField(input, 'plan');
    rawCatalog = readOwnField(input, 'catalog');
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'input',
          'Compile input could not be read.'
        ),
      ],
    };
  }
  let limits: CegLimits;
  try {
    limits = resolveLimits(rawLimits as Partial<CegLimits> | undefined);
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_LIMIT_EXCEEDED',
          'limits',
          'Invalid CEG compiler limits.'
        ),
      ],
    };
  }
  const interpreted = interpretCegSource(rawSource as CegSourceV1, limits);
  if (!interpreted.ok)
    return { ok: false, diagnostics: interpreted.diagnostics };
  const source = interpreted.source;
  let catalog: EvidenceCatalog;
  if (rawCatalog !== undefined) {
    const snapped = snapshotCatalog(rawCatalog);
    if (!snapped) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_IMAGE_INVALID',
            'catalog',
            'Catalog must be a valid evidence catalog object.'
          ),
        ],
      };
    }
    catalog = snapped;
  } else {
    const opened = openEvidenceCatalog(rawImage as KarImageInput);
    if (!opened.ok) return { ok: false, diagnostics: opened.diagnostics };
    catalog = opened.catalog;
  }
  const diagnostics = lintCegSource(source, { catalog, plan: rawPlan });
  if (hasErrors(diagnostics)) return { ok: false, diagnostics };

  const resolved = new Map<string, string>();
  for (const alias of Object.keys(source.evidence)) {
    const selector = source.evidence[alias];
    if (!selector) continue;
    const match = resolveEvidenceSelector(
      selector,
      catalog,
      `evidence.${alias}`
    );
    if (!match.ok)
      return {
        ok: false,
        diagnostics: sortDiagnostics([...diagnostics, match.diagnostic]),
      };
    resolved.set(alias, match.id);
  }

  const nodeIdByName = new Map<string, string>();
  const nodes = Object.keys(source.concepts)
    .sort(compareText)
    .map((name) => {
      const id = cegNodeId(name);
      nodeIdByName.set(name, id);
      return { id };
    });
  const relations: Relation[] = [];
  const relationIds = new Set<string>();
  for (const relation of source.relations) {
    const from = nodeIdByName.get(relation.from);
    const to = nodeIdByName.get(relation.to);
    if (!from || !to) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_DANGLING_RELATION',
            'relations',
            'Relation endpoint was not compiled.'
          ),
        ],
      };
    }
    const id = cegRelationId(from, relation.type, to);
    if (relationIds.has(id)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_DUPLICATE_RELATION',
            'relations',
            'Compiled relation id collided.'
          ),
        ],
      };
    }
    relationIds.add(id);
    relations.push({ id, from, relation: relation.type, to });
  }
  relations.sort((left, right) => compareText(left.id, right.id));

  const bindings: EvidenceBinding[] = [];
  const bindingIds = new Set<string>();
  for (const binding of source.bindings) {
    const nodeId = nodeIdByName.get(binding.concept);
    const evidenceId = resolved.get(binding.evidence);
    if (!nodeId || !evidenceId) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_UNKNOWN_EVIDENCE',
            'bindings',
            'Binding could not be resolved.'
          ),
        ],
      };
    }
    const requirements = [...binding.requirements].sort(compareText);
    const authority = binding.authority ?? null;
    const unauthorized = binding.unauthorized === true ? true : null;
    const validFrom = binding.validFrom ?? null;
    const validUntil = binding.validUntil ?? null;
    if (binding.provenance !== undefined && binding.provenance.length === 0) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'bindings',
            'Binding provenance must be a non-empty string.'
          ),
        ],
      };
    }
    const provenance = binding.provenance ?? null;
    const id = cegBindingId({
      nodeId,
      evidenceId,
      requirements,
      authority,
      unauthorized,
      validFrom,
      validUntil,
      provenance,
    });
    if (bindingIds.has(id)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_DUPLICATE_BINDING',
            'bindings',
            'Compiled binding id collided.'
          ),
        ],
      };
    }
    bindingIds.add(id);
    const committed: EvidenceBinding = { id, nodeId, evidenceId, requirements };
    if (authority !== null) committed.authority = authority;
    if (unauthorized === true) committed.unauthorized = true;
    if (validFrom) committed.validFrom = validFrom;
    if (validUntil) committed.validUntil = validUntil;
    if (provenance !== null) committed.provenance = provenance;
    bindings.push(committed);
  }
  bindings.sort((left, right) => compareText(left.id, right.id));

  const graph: Graph = {
    version: 1,
    knowledgeRoot: catalog.knowledgeRoot,
    provenance: { producer: CEG_COMPILER_PRODUCER },
    nodes,
    relations,
    bindings,
  };
  const prepared = prepareGraph(graph);
  if (!prepared) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'The compiler produced a graph the frozen KAR parser rejected.'
        ),
      ],
    };
  }
  const sidecar: KarSidecarV1 = {
    version: 1,
    stateRoot: catalog.stateRoot,
    objectRoot: catalog.objectRoot,
    commitDigest: catalog.commitDigest,
    knowledgeRoot: catalog.knowledgeRoot,
    graph: prepared,
  };
  const semanticRoot = semanticRootOf(prepared);
  const bytes = `${canonicalize(sidecar)}\n`;
  const buildInfo: CegBuildRecord = {
    format: CEG_BUILD_FORMAT,
    identity: {
      compiler: { id: CEG_COMPILER_ID, version: CEG_SOURCE_VERSION },
      configRoot: digest({
        format: 'ceg-build-config-1',
        compiler: CEG_COMPILER_ID,
        version: CEG_SOURCE_VERSION,
        producer: CEG_COMPILER_PRODUCER,
        limits,
      }),
      sourceRoot: digest({ format: CEG_SOURCE_VERSION, source }),
      image: {
        stateRoot: catalog.stateRoot,
        objectRoot: catalog.objectRoot,
        commitDigest: catalog.commitDigest,
        knowledgeRoot: catalog.knowledgeRoot,
      },
      semanticRoot,
      sidecarDigest: digest(sidecar),
    },
  };
  return {
    ok: true,
    sidecar,
    bytes,
    diagnostics: diagnostics.filter((item) => item.severity !== 'error'),
    buildInfo,
    semanticRoot,
  };
}

export function serializeCegBuild(record: CegBuildRecord): string {
  if (!isPlainRecord(record)) {
    throw new TypeError('CEG build record must be a plain object.');
  }
  const format = readOwnField(record, 'format');
  const identity = readOwnField(record, 'identity');
  if (format !== CEG_BUILD_FORMAT || !isPlainRecord(identity)) {
    throw new TypeError(
      'CEG build record must provide own format and identity object.'
    );
  }
  return `${canonicalize({ format, identity })}\n`;
}
