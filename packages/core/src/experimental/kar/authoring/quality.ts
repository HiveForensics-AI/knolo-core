import { prepareGraph, semanticRootOf } from '../graph.js';
import { validatePlan } from '../plan.js';
import { FRONTIERS, type Frontier, type Graph } from '../types.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import { compareText } from './model.js';

export type CegQuality = {
  nodeCount: number;
  relationCount: number;
  bindingCount: number;
  relationTypeDistribution: Record<string, number>;
  bindingsPerNode: { min: number; max: number; mean: number };
  requirementsPerBinding: { min: number; max: number; mean: number };
  unboundNodes: number;
  componentCount: number;
  largestComponent: number;
  evidenceCount: number;
  evidenceReuse: number;
  temporalBindingCount: number;
  authorityBindingCount: number;
  semanticRoot: string;
};

export function inspectCegQuality(
  graphInput: unknown
):
  | { ok: true; quality: CegQuality }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const graph = graphFrom(graphInput);
  if (!graph)
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'Quality inspection requires a committed evidence graph.'
        ),
      ],
    };
  const distribution = new Map<string, number>();
  for (const relation of graph.relations) {
    distribution.set(
      relation.relation,
      (distribution.get(relation.relation) ?? 0) + 1
    );
  }
  const bindingsByNode = new Map<string, number>();
  for (const node of graph.nodes) bindingsByNode.set(node.id, 0);
  const evidenceUse = new Map<string, number>();
  let temporal = 0;
  let authority = 0;
  const requirementCounts: number[] = [];
  for (const binding of graph.bindings) {
    bindingsByNode.set(
      binding.nodeId,
      (bindingsByNode.get(binding.nodeId) ?? 0) + 1
    );
    evidenceUse.set(
      binding.evidenceId,
      (evidenceUse.get(binding.evidenceId) ?? 0) + 1
    );
    if (binding.validFrom || binding.validUntil) temporal += 1;
    if (binding.authority !== undefined) authority += 1;
    requirementCounts.push(binding.requirements.length);
  }
  const bindingCounts = [...bindingsByNode.values()];
  const components = componentSizes(graph);
  return {
    ok: true,
    quality: {
      nodeCount: graph.nodes.length,
      relationCount: graph.relations.length,
      bindingCount: graph.bindings.length,
      relationTypeDistribution: sortRecord(distribution),
      bindingsPerNode: summarize(bindingCounts),
      requirementsPerBinding: summarize(requirementCounts),
      unboundNodes: bindingCounts.filter((count) => count === 0).length,
      componentCount: components.length,
      largestComponent: components.reduce(
        (max, size) => Math.max(max, size),
        0
      ),
      evidenceCount: evidenceUse.size,
      evidenceReuse: [...evidenceUse.values()].filter((count) => count > 1)
        .length,
      temporalBindingCount: temporal,
      authorityBindingCount: authority,
      semanticRoot: semanticRootOf(graph),
    },
  };
}

export type KarReadiness = {
  diagnostics: CegDiagnostic[];
  mappedRelations: string[];
  unmappedRelations: string[];
};

export function inspectKarReadiness(
  graphInput: unknown,
  plans: readonly unknown[]
):
  | { ok: true; readiness: KarReadiness }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const graph = graphFrom(graphInput);
  if (!graph)
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'Readiness inspection requires a committed evidence graph.'
        ),
      ],
    };
  if (!Array.isArray(plans)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PLAN_INVALID',
          'plans',
          'Readiness inspection requires an array of plans.'
        ),
      ],
    };
  }
  let planCount: number;
  try {
    planCount = plans.length;
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PLAN_INVALID',
          'plans',
          'Readiness inspection requires an array of plans.'
        ),
      ],
    };
  }
  const planSnapshots: unknown[] = [];
  for (let index = 0; index < planCount; index += 1) {
    let currentLen: number;
    try {
      currentLen = plans.length;
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
    if (currentLen !== planCount) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
    let present: boolean;
    try {
      present = Object.prototype.hasOwnProperty.call(plans, String(index));
    } catch {
      present = false;
    }
    if (!present) {
      planSnapshots.push(undefined);
      continue;
    }
    let item: unknown;
    try {
      item = plans[index];
    } catch {
      item = undefined;
    }
    try {
      if (plans.length !== planCount) {
        return {
          ok: false,
          diagnostics: [
            diagnostic(
              'error',
              'CEG_PLAN_INVALID',
              'plans',
              'Plans array length changed during readiness inspection.'
            ),
          ],
        };
      }
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
    planSnapshots.push(item);
  }
  const diagnostics: CegDiagnostic[] = [];
  const symbols = [
    ...new Set(graph.relations.map((relation) => relation.relation)),
  ].sort(compareText);
  const mapped = new Set<string>();
  const unmapped = new Set(symbols);
  for (let index = 0; index < planSnapshots.length; index += 1) {
    const rawPlan = planSnapshots[index];
    const planSnap = isPlainObject(rawPlan)
      ? snapshotPlainValue(rawPlan, new Set(), 0, { count: 0 })
      : { ok: false as const };
    if (!planSnap.ok || !isPlainObject(planSnap.value)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_INVALID',
          `plans[${index}]`,
          'Plan is not valid, so readiness skipped it.'
        )
      );
      continue;
    }
    const plan = validatePlan(planSnap.value);
    if (!plan) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_INVALID',
          `plans[${index}]`,
          'Plan is not valid, so readiness skipped it.'
        )
      );
      continue;
    }
    const rawFrontierMap = planSnap.value.frontierMap as Record<
      string,
      Frontier
    >;
    const safeFrontierMap = Object.create(null) as Record<string, Frontier>;
    for (const key of Object.keys(rawFrontierMap)) {
      Object.defineProperty(safeFrontierMap, key, {
        configurable: true,
        enumerable: true,
        value: rawFrontierMap[key],
        writable: true,
      });
    }
    const counts = new Map<Frontier, number>();
    for (const frontier of FRONTIERS) counts.set(frontier, 0);
    for (const [symbol, frontier] of Object.entries(safeFrontierMap)) {
      if (symbols.includes(symbol)) {
        mapped.add(symbol);
        unmapped.delete(symbol);
      }
      const count = graph.relations.filter(
        (relation) => relation.relation === symbol
      ).length;
      counts.set(frontier, (counts.get(frontier) ?? 0) + count);
    }
    for (const frontier of FRONTIERS) {
      if (!Object.values(safeFrontierMap).includes(frontier)) continue;
      if ((counts.get(frontier) ?? 0) > 0) continue;
      const code =
        frontier === 'F_O'
          ? 'CEG_PLAN_EMPTY_OPPOSITION'
          : frontier === 'F_Q'
            ? 'CEG_PLAN_EMPTY_QUALIFICATION'
            : 'CEG_PLAN_EMPTY_FRONTIER';
      diagnostics.push(
        diagnostic(
          'warning',
          code,
          `plans[${index}].${frontier}`,
          `Frontier ${frontier} has no relation of the mapped type.`
        )
      );
    }
    for (const frontier of FRONTIERS) {
      for (const requirement of plan.requirements[frontier]) {
        if (
          !graph.bindings.some((binding) =>
            binding.requirements.includes(requirement)
          )
        ) {
          diagnostics.push(
            diagnostic(
              'warning',
              'CEG_PLAN_REQUIREMENT_UNBOUND',
              `plans[${index}].${frontier}.${requirement}`,
              `Requirement "${requirement}" is never bound.`
            )
          );
        }
      }
    }
  }
  for (const symbol of symbols) {
    if (!mapped.has(symbol)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_UNMAPPED_RELATION',
          symbol,
          `Relation "${symbol}" is not used by the supplied plans.`
        )
      );
    }
  }
  return {
    ok: true,
    readiness: {
      diagnostics,
      mappedRelations: [...mapped].sort(compareText),
      unmappedRelations: [...unmapped].sort(compareText),
    },
  };
}

const MAX_SNAPSHOT_DEPTH = 32;
const MAX_SNAPSHOT_NODES = 500_000;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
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
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = () => {};

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
  ...(WEAK_REF_DEREF
    ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
];

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, obj, [key]) as boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    // Reject own Symbol.toStringTag before Object.prototype.toString so built-ins
    // (e.g. Error, arguments) cannot spoof '[object Object]' or invoke tag getters
    // without calling structuredClone.
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function safeOwnPresentField(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!hasOwn(record, key))
      return { ok: true, present: false, value: undefined };
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function snapshotPlainValue(
  value: unknown,
  active: Set<object>,
  depth: number,
  budget: { count: number }
): { ok: true; value: unknown } | { ok: false } {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Object.is(value, -0)) return { ok: false };
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_SNAPSHOT_DEPTH) return { ok: false };
  budget.count += 1;
  if (budget.count > MAX_SNAPSHOT_NODES) return { ok: false };
  if (Array.isArray(value)) {
    active.add(value);
    let len: number;
    try {
      len = value.length;
    } catch {
      active.delete(value);
      return { ok: false };
    }
    const copy: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        let raw: unknown;
        try {
          if (value.length !== len) return { ok: false };
          if (!hasOwn(value, i)) return { ok: false };
          raw = value[i];
          if (value.length !== len) return { ok: false };
        } catch {
          return { ok: false };
        }
        const child = snapshotPlainValue(raw, active, depth + 1, budget);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      try {
        if (value.length !== len) return { ok: false };
      } catch {
        return { ok: false };
      }
    } finally {
      active.delete(value);
    }
    return { ok: true, value: copy };
  }
  if (!isPlainObject(value)) return { ok: false };
  active.add(value);
  const copy = Object.create(null) as Record<string, unknown>;
  try {
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlainValue(raw, active, depth + 1, budget);
      if (!child.ok) return child;
      Object.defineProperty(copy, key, {
        configurable: true,
        enumerable: true,
        value: child.value,
        writable: true,
      });
    }
  } finally {
    active.delete(value);
  }
  return { ok: true, value: copy };
}

function graphFrom(value: unknown): Graph | null {
  if (!isPlainObject(value)) return null;
  const graphField = safeOwnPresentField(value, 'graph');
  if (!graphField.ok) return null;
  let candidate: unknown = value;
  let hasSidecarRoot = false;
  let sidecarRoot: unknown = undefined;
  if (graphField.present && graphField.value !== undefined) {
    if (!isPlainObject(graphField.value)) return null;
    candidate = graphField.value;
    const rootField = safeOwnPresentField(value, 'knowledgeRoot');
    if (!rootField.ok) return null;
    hasSidecarRoot = rootField.present;
    sidecarRoot = rootField.value;
  }
  const snapped = snapshotPlainValue(candidate, new Set(), 0, { count: 0 });
  if (!snapped.ok) return null;
  const prepared = prepareGraph(snapped.value);
  if (!prepared) return null;
  if (hasSidecarRoot) {
    if (
      typeof sidecarRoot !== 'string' ||
      sidecarRoot !== prepared.knowledgeRoot
    ) {
      return null;
    }
  }
  return prepared;
}

function summarize(values: number[]): {
  min: number;
  max: number;
  mean: number;
} {
  if (values.length === 0) return { min: 0, max: 0, mean: 0 };
  let min = values[0] ?? 0;
  let max = values[0] ?? 0;
  let sum = 0;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
    sum += value;
  }
  return { min, max, mean: Number((sum / values.length).toFixed(6)) };
}

function sortRecord(
  value: ReadonlyMap<string, number>
): Record<string, number> {
  const sorted: Record<string, number> = {};
  for (const key of [...value.keys()].sort(compareText)) {
    Object.defineProperty(sorted, key, {
      configurable: true,
      enumerable: true,
      value: value.get(key) ?? 0,
      writable: true,
    });
  }
  return sorted;
}

function componentSizes(graph: Graph): number[] {
  const ids = graph.nodes.map((node) => node.id);
  const index = new Map(ids.map((id, position) => [id, position]));
  const parent = ids.map((_, position) => position);
  const find = (value: number): number => {
    let cursor = value;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor] ?? cursor] ?? cursor;
      cursor = parent[cursor] ?? cursor;
    }
    return cursor;
  };
  for (const relation of graph.relations) {
    const left = index.get(relation.from);
    const right = index.get(relation.to);
    if (left === undefined || right === undefined) continue;
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[b] = a;
  }
  const sizes = new Map<number, number>();
  ids.forEach((_, position) => {
    const root = find(position);
    sizes.set(root, (sizes.get(root) ?? 0) + 1);
  });
  return [...sizes.values()].sort((left, right) => right - left);
}
