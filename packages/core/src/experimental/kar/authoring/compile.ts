import { canonicalize, digest } from '../canonicalize.js';
import { prepareGraph, semanticRootOf } from '../graph.js';
import type { EvidenceBinding, Graph, KarSidecarV1, Relation } from '../types.js';
import { openEvidenceCatalog, resolveEvidenceSelector, type EvidenceCatalog } from './catalog.js';
import {
  CEG_BUILD_FORMAT,
  CEG_COMPILER_ID,
  CEG_COMPILER_PRODUCER,
  CEG_SOURCE_VERSION,
  resolveLimits,
  type CegLimits,
} from './constants.js';
import { diagnostic, hasErrors, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import { cegBindingId, cegNodeId, cegRelationId } from './ids.js';
import { lintCegSource } from './lint.js';
import { compareText, interpretCegSource, type CegSourceV1 } from './model.js';
import type { KarImageInput } from '../v5.js';

export type CegBuildRecord = {
  format: typeof CEG_BUILD_FORMAT;
  identity: {
    compiler: { id: typeof CEG_COMPILER_ID; version: typeof CEG_SOURCE_VERSION };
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

export type CegCompilation = {
  ok: true;
  sidecar: KarSidecarV1;
  bytes: string;
  diagnostics: CegDiagnostic[];
  buildInfo: CegBuildRecord;
  semanticRoot: string;
} | {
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
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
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
const WEAK_PROBE: object = {};

type ReadFieldResult =
  | { ok: true; present: boolean; value: unknown }
  | { ok: false };

function readOwnField(record: object, key: string): ReadFieldResult {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (record as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    // not Date
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    // not Map
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    // not Set
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not WeakSet
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      // not RegExp
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not SharedArrayBuffer
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      // not TypedArray
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      // not DataView
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      // not boxed primitive
    }
  }
  if (value instanceof Error) return true;
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
        return false;
      }
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isValidCatalog(value: unknown): value is EvidenceCatalog {
  if (!isPlainRecord(value)) return false;
  const fields = ['stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot'] as const;
  for (const key of fields) {
    const f = readOwnField(value, key);
    if (!f.ok || !f.present || typeof f.value !== 'string' || f.value.length === 0) {
      return false;
    }
  }
  return true;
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
        diagnostic('error', 'CEG_SOURCE_INVALID', 'input', 'Compilation input must be a plain object.'),
      ],
    };
  }
  const sourceField = readOwnField(input, 'source');
  const imageField = readOwnField(input, 'image');
  const planField = readOwnField(input, 'plan');
  const limitsField = readOwnField(input, 'limits');
  const catalogField = readOwnField(input, 'catalog');
  if (
    !sourceField.ok ||
    !imageField.ok ||
    !planField.ok ||
    !limitsField.ok ||
    !catalogField.ok
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic('error', 'CEG_SOURCE_INVALID', 'input', 'Compilation input fields could not be read.'),
      ],
    };
  }
  let limits: CegLimits;
  try {
    limits = resolveLimits(
      limitsField.present ? (limitsField.value as Partial<CegLimits> | undefined) : undefined
    );
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic('error', 'CEG_SOURCE_INVALID', 'limits', 'Compilation limits are invalid.'),
      ],
    };
  }
  const interpreted = interpretCegSource(sourceField.value as CegSourceV1, limits);
  if (!interpreted.ok) return { ok: false, diagnostics: interpreted.diagnostics };
  const source = interpreted.source;
  let opened: { ok: true; catalog: EvidenceCatalog } | { ok: false; diagnostics: CegDiagnostic[] };
  if (catalogField.present && catalogField.value !== undefined) {
    if (!isValidCatalog(catalogField.value)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_SOURCE_INVALID', 'catalog', 'Provided evidence catalog is invalid.'),
        ],
      };
    }
    opened = { ok: true as const, catalog: catalogField.value };
  } else {
    opened = openEvidenceCatalog(imageField.value as KarImageInput);
  }
  if (!opened.ok) return { ok: false, diagnostics: opened.diagnostics };
  const diagnostics = lintCegSource(source, {
    catalog: opened.catalog,
    plan: planField.present ? planField.value : undefined,
  });
  if (hasErrors(diagnostics)) return { ok: false, diagnostics };

  const resolved = new Map<string, string>();
  for (const alias of Object.keys(source.evidence)) {
    const selectorField = readOwnField(source.evidence, alias);
    if (!selectorField.ok || !selectorField.present || !selectorField.value) continue;
    const match = resolveEvidenceSelector(
      selectorField.value as CegSourceV1['evidence'][string],
      opened.catalog,
      `evidence.${alias}`
    );
    if (!match.ok) {
      return { ok: false, diagnostics: sortDiagnostics([...diagnostics, match.diagnostic]) };
    }
    resolved.set(alias, match.id);
  }

  const nodeIdByName = new Map<string, string>();
  const nodes = Object.keys(source.concepts).sort(compareText).map((name) => {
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
          diagnostic('error', 'CEG_DANGLING_RELATION', 'relations', 'Relation endpoint was not compiled.'),
        ],
      };
    }
    const id = cegRelationId(from, relation.type, to);
    if (relationIds.has(id)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_DUPLICATE_RELATION', 'relations', 'Compiled relation id collided.'),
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
          diagnostic('error', 'CEG_UNKNOWN_EVIDENCE', 'bindings', 'Binding could not be resolved.'),
        ],
      };
    }
    const requirements = [...binding.requirements].sort(compareText);
    const authority = binding.authority ?? null;
    const unauthorized = binding.unauthorized === true ? true : null;
    const validFrom = binding.validFrom ?? null;
    const validUntil = binding.validUntil ?? null;
    if (binding.provenance !== undefined && binding.provenance.length === 0) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'bindings', 'Binding provenance must be a non-empty string.')] };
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
          diagnostic('error', 'CEG_DUPLICATE_BINDING', 'bindings', 'Compiled binding id collided.'),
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
    knowledgeRoot: opened.catalog.knowledgeRoot,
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
    stateRoot: opened.catalog.stateRoot,
    objectRoot: opened.catalog.objectRoot,
    commitDigest: opened.catalog.commitDigest,
    knowledgeRoot: opened.catalog.knowledgeRoot,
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
        stateRoot: opened.catalog.stateRoot,
        objectRoot: opened.catalog.objectRoot,
        commitDigest: opened.catalog.commitDigest,
        knowledgeRoot: opened.catalog.knowledgeRoot,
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
  const formatField = readOwnField(record, 'format');
  const identityField = readOwnField(record, 'identity');
  if (
    !formatField.ok ||
    !identityField.ok ||
    formatField.value !== CEG_BUILD_FORMAT ||
    !isPlainRecord(identityField.value)
  ) {
    throw new TypeError('CEG build record must have a valid format and identity.');
  }
  return `${canonicalize(record)}\n`;
}
