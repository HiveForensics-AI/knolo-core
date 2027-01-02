import { types as utilTypes } from 'node:util';
import { KarError } from '@knolo/core/kar';
import {
  KNOLO_KITE_EVALUATE_DESCRIPTION,
  KNOLO_KITE_VERIFY_DESCRIPTION,
  KNOLO_SEARCH_DESCRIPTION,
  KnoloOpenClawService,
  KnoloPluginError,
} from '@knolo/tools';
import { createTool, type Tool } from '@mastra/core/tools';
import * as z from 'zod/v4';
import {
  knoloPluginConfig,
  loadKnoloMastraConfigFile as readKnoloMastraConfigFile,
  parseKnoloMastraConfig,
  type KnoloMastraConfig,
} from './config.js';
import {
  CORTEX_VERIFY_STATEMENT,
  evaluateEvidence,
  KAR_SATISFIED_STATEMENT,
  verifyCortexEvidence,
  verifyEvidence,
} from './evidence.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';

export type { KnoloMastraConfig };

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const MAX_ARRAY_LENGTH = 10_000;
const MAX_SNAPSHOT_DEPTH = 64;
const MAX_SNAPSHOT_NODES = 100_000;

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const WEAK_PROBE: object = {};

const TOOL_FAILURE_ERRORS = new WeakSet<Error>();

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

function hasBuiltinBrand(value: object): boolean {
  try {
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isPromise(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isArrayBufferView(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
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

function hasOwnProtoKeySafe(value: object): boolean {
  try {
    return REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
  } catch {
    return true;
  }
}

function isKnoloPluginErrorSafe(error: unknown): error is KnoloPluginError {
  try {
    return error instanceof KnoloPluginError;
  } catch {
    return false;
  }
}

function requirePlainRecord(
  value: unknown,
  label: string
): Record<string, unknown> {
  if (!isPlainRecord(value) || hasOwnProtoKeySafe(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a plain JSON object.`
    );
  }
  return value;
}

function readOwnProp(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label}.${key} could not be read.`
    );
  }
}

function readDenseArray(value: unknown, label: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new KnoloPluginError('QUERY_INVALID', `${label} must be an array.`);
  }
  if (!isArr) {
    throw new KnoloPluginError('QUERY_INVALID', `${label} must be an array.`);
  }
  const arr = value as unknown[];
  let len: number;
  try {
    len = arr.length;
  } catch {
    throw new KnoloPluginError('QUERY_INVALID', `${label} has invalid length.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new KnoloPluginError('QUERY_INVALID', `${label} has invalid length.`);
  }
  const out: unknown[] = [];
  try {
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, arr, [0]) ||
        !REFLECT_APPLY(HAS_OWN, arr, [len - 1]))
    ) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must not be sparse.`
      );
    }
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not be sparse.`
        );
      }
      out.push(arr[i]);
    }
    if (!Object.is(arr.length, len)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} mutated during read.`
      );
    }
  } catch (error) {
    if (isKnoloPluginErrorSafe(error)) throw error;
    throw new KnoloPluginError('QUERY_INVALID', `${label} must be an array.`);
  }
  return out;
}

function snapshotValue(
  value: unknown,
  label: string,
  depth = 0,
  ancestors = new Set<object>(),
  budget = { nodes: 0 }
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must contain only JSON-compatible values.`
    );
  }
  if (depth >= MAX_SNAPSHOT_DEPTH) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds maximum nesting depth.`
    );
  }
  budget.nodes += 1;
  if (budget.nodes > MAX_SNAPSHOT_NODES) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds maximum node budget.`
    );
  }
  if (ancestors.has(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must not contain circular references.`
    );
  }
  if (isArraySafe(value)) {
    ancestors.add(value);
    try {
      const items = readDenseArray(value, label);
      const out: unknown[] = [];
      for (let i = 0; i < items.length; i += 1) {
        out.push(snapshotValue(items[i], label, depth + 1, ancestors, budget));
      }
      return out;
    } finally {
      ancestors.delete(value);
    }
  }
  const record = requirePlainRecord(value, label);
  ancestors.add(record);
  try {
    let keys: string[];
    try {
      keys = Object.keys(record);
    } catch {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} keys could not be read.`
      );
    }
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (key === '__proto__') {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not contain an own __proto__ property.`
        );
      }
      const prop = readOwnProp(record, key, label);
      out[key] = snapshotValue(prop, label, depth + 1, ancestors, budget);
    }
    return out;
  } finally {
    ancestors.delete(record);
  }
}

function snapshotPlainRecord(
  value: unknown,
  label: string
): Record<string, unknown> {
  requirePlainRecord(value, label);
  return snapshotValue(value, label) as Record<string, unknown>;
}

function readNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a non-empty string.`
    );
  }
  return value;
}

function readOptionalNonEmptyString(
  value: unknown,
  label: string
): string | undefined {
  if (value === undefined) return undefined;
  return readNonEmptyString(value, label);
}

function readOptionalPositiveSafeInt(
  value: unknown,
  label: string
): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 1
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a positive integer.`
    );
  }
  return value;
}

function readOptionalNonNegativeSafeInt(
  value: unknown,
  label: string
): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a non-negative integer.`
    );
  }
  return value;
}

function readOptionalStringArray(
  value: unknown,
  label: string
): string[] | undefined {
  if (value === undefined) return undefined;
  const items = readDenseArray(value, label);
  const out: string[] = [];
  for (const item of items) {
    out.push(readNonEmptyString(item, `${label} entry`));
  }
  return out;
}

const nonNegativeIntSchema = z
  .number()
  .int()
  .min(0)
  .refine((value) => Number.isSafeInteger(value) && !Object.is(value, -0), {
    message: 'Value must be a non-negative integer and must not be -0.',
  });

// Zod's z.record() silently skips own "__proto__" keys when building its output
// object, and unguarded Array.isArray / hasOwn calls throw on revoked Proxies.
const jsonObject = z.preprocess(
  (value, context) => {
    if (!isPlainRecord(value) || hasOwnProtoKeySafe(value)) {
      context.addIssue({
        code: 'custom',
        message:
          'JSON objects must be plain objects without an own __proto__ property.',
      });
      return z.NEVER;
    }
    return value;
  },
  z.record(z.string(), z.unknown())
);

const planSchema = jsonObject;

type MastraTool = Tool<any, any, any, any, any, string, any>;

function toolFailure(error: unknown): Error {
  try {
    if (error instanceof Error && TOOL_FAILURE_ERRORS.has(error)) {
      return error;
    }
    if (error instanceof KarError) {
      const message =
        typeof error.message === 'string' && error.message.length > 0
          ? error.message
          : 'Invalid KAR request.';
      const wrapped = new Error(`QUERY_INVALID: ${message}`);
      TOOL_FAILURE_ERRORS.add(wrapped);
      return wrapped;
    }
    if (error instanceof KnoloPluginError) {
      const code =
        typeof error.code === 'string' && error.code.length > 0
          ? error.code
          : 'IMAGE_UNAVAILABLE';
      const message =
        typeof error.message === 'string' && error.message.length > 0
          ? error.message
          : 'Knolo request failed.';
      const wrapped = new Error(`${code}: ${message}`);
      TOOL_FAILURE_ERRORS.add(wrapped);
      return wrapped;
    }
  } catch {
    // Fall through to generic wrapped failure.
  }
  const wrapped = new Error('IMAGE_UNAVAILABLE: Knolo request failed.');
  TOOL_FAILURE_ERRORS.add(wrapped);
  return wrapped;
}

function callerFrom(config: KnoloMastraConfig) {
  return { agentId: config.agentId };
}

function kiteRequest(rawInput: Record<string, unknown>) {
  const mountId = readNonEmptyString(
    readOwnProp(rawInput, 'mountId', 'kite input'),
    'mountId'
  );
  const contract = snapshotPlainRecord(
    readOwnProp(rawInput, 'contract', 'kite input'),
    'contract'
  );
  const rules = snapshotPlainRecord(
    readOwnProp(rawInput, 'rules', 'kite input'),
    'rules'
  );
  const rawCompleteness = readOwnProp(rawInput, 'completeness', 'kite input');
  const completeness =
    rawCompleteness === undefined
      ? undefined
      : snapshotPlainRecord(rawCompleteness, 'completeness');
  const rawChanges = readOwnProp(rawInput, 'changes', 'kite input');
  const changes =
    rawChanges === undefined
      ? undefined
      : snapshotPlainRecord(rawChanges, 'changes');
  const rawBounds = readOwnProp(rawInput, 'bounds', 'kite input');
  const bounds =
    rawBounds === undefined
      ? undefined
      : snapshotPlainRecord(rawBounds, 'bounds');
  const rawGraph = readOwnProp(rawInput, 'graph', 'kite input');
  const graph =
    rawGraph === undefined ? undefined : snapshotPlainRecord(rawGraph, 'graph');
  const question = readOptionalNonEmptyString(
    readOwnProp(rawInput, 'question', 'kite input'),
    'question'
  );
  const asOf = readOptionalNonEmptyString(
    readOwnProp(rawInput, 'asOf', 'kite input'),
    'asOf'
  );
  return {
    mountId,
    contract,
    rules,
    ...(completeness === undefined ? {} : { completeness }),
    ...(changes === undefined ? {} : { changes }),
    ...(bounds === undefined ? {} : { bounds }),
    ...(graph === undefined ? {} : { graph }),
    ...(question === undefined ? {} : { question }),
    ...(asOf === undefined ? {} : { asOf }),
  };
}

async function run<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toolFailure(error);
  }
}

function guardMastraTool(created: MastraTool, toolName: string): MastraTool {
  const innerExecute = created.execute;
  if (typeof innerExecute !== 'function') return created;
  created.execute = async (inputData: unknown, context?: any) =>
    run(async () => {
      const safeInput = snapshotPlainRecord(inputData, `${toolName} input`);
      return await innerExecute.call(created, safeInput, context);
    });
  return created;
}

function knoloToolSet(
  config: KnoloMastraConfig,
  service: KnoloOpenClawService,
  graphs: ReadonlyMap<string, PinnedKarGraph>
): Record<string, MastraTool> {
  // Caller identity is the config agentId captured here. Tool arguments and
  // the Mastra execute context cannot change it.
  const caller = callerFrom(config);
  const tools: Record<string, MastraTool> = {
    knolo_search: guardMastraTool(
      createTool({
        id: 'knolo_search',
        description: KNOLO_SEARCH_DESCRIPTION,
        inputSchema: z.object({
          query: z.string().min(1),
          imageIds: z.array(z.string().min(1)).optional(),
          limit: z.number().int().min(1).optional(),
        }),
        execute: async (rawInput: unknown) =>
          run(() => {
            const input = requirePlainRecord(rawInput, 'knolo_search input');
            const query = readNonEmptyString(
              readOwnProp(input, 'query', 'knolo_search'),
              'query'
            );
            const imageIds = readOptionalStringArray(
              readOwnProp(input, 'imageIds', 'knolo_search'),
              'imageIds'
            );
            const limit = readOptionalPositiveSafeInt(
              readOwnProp(input, 'limit', 'knolo_search'),
              'limit'
            );
            return service.search(
              {
                query,
                ...(imageIds === undefined ? {} : { imageIds }),
                ...(limit === undefined
                  ? {}
                  : { limit: Math.min(limit, config.maxHits) }),
              },
              caller
            );
          }),
      }),
      'knolo_search'
    ),
    knolo_get: guardMastraTool(
      createTool({
        id: 'knolo_get',
        description:
          'Read an authorized Knolo evidence object at the state root returned by search.',
        inputSchema: z.object({
          imageId: z.string().min(1),
          objectId: z.string().min(1),
          stateRoot: z.string().min(1),
          start: nonNegativeIntSchema.optional(),
          end: nonNegativeIntSchema.optional(),
        }),
        execute: async (rawInput: unknown) =>
          run(() => {
            const input = requirePlainRecord(rawInput, 'knolo_get input');
            const imageId = readNonEmptyString(
              readOwnProp(input, 'imageId', 'knolo_get'),
              'imageId'
            );
            const objectId = readNonEmptyString(
              readOwnProp(input, 'objectId', 'knolo_get'),
              'objectId'
            );
            const stateRoot = readNonEmptyString(
              readOwnProp(input, 'stateRoot', 'knolo_get'),
              'stateRoot'
            );
            const start = readOptionalNonNegativeSafeInt(
              readOwnProp(input, 'start', 'knolo_get'),
              'start'
            );
            const end = readOptionalNonNegativeSafeInt(
              readOwnProp(input, 'end', 'knolo_get'),
              'end'
            );
            return service.get(
              {
                imageId,
                objectId,
                stateRoot,
                ...(start === undefined ? {} : { start }),
                ...(end === undefined ? {} : { end }),
              },
              caller
            );
          }),
      }),
      'knolo_get'
    ),
    knolo_verify: guardMastraTool(
      createTool({
        id: 'knolo_verify',
        description:
          'Verify the local bytes and V5 roots for approved Knolo Knowledge Images. A matching pin stays valid when sources are stale. builtAt and stale are set only when the mount records source roots.',
        inputSchema: z.object({
          imageId: z.string().min(1).optional(),
        }),
        execute: async (rawInput: unknown) =>
          run(async () => {
            const input = requirePlainRecord(rawInput, 'knolo_verify input');
            const imageId = readOptionalNonEmptyString(
              readOwnProp(input, 'imageId', 'knolo_verify'),
              'imageId'
            );
            return {
              results: await service.verify(imageId, caller),
            };
          }),
      }),
      'knolo_verify'
    ),
    knolo_status: guardMastraTool(
      createTool({
        id: 'knolo_status',
        description:
          'Show the caller-visible, verified Knolo Knowledge Image mounts. When a mount records source roots, the result includes builtAt and whether those sources are stale.',
        inputSchema: z.object({}),
        execute: async (rawInput: unknown) =>
          run(async () => {
            requirePlainRecord(rawInput, 'knolo_status input');
            return {
              mounts: await service.statusWithFreshness(caller),
            };
          }),
      }),
      'knolo_status'
    ),
  };

  if (
    config.mounts.some(
      (mount) =>
        mount.kite !== undefined && mount.agents.includes(config.agentId)
    )
  ) {
    const kiteSchema = {
      mountId: z.string().min(1),
      contract: jsonObject,
      rules: jsonObject,
      completeness: jsonObject.optional(),
      changes: jsonObject.optional(),
      bounds: jsonObject.optional(),
      graph: jsonObject.optional(),
      question: z.string().min(1).optional(),
      asOf: z.string().min(1).optional(),
    };
    tools.knolo_kite_evaluate = guardMastraTool(
      createTool({
        id: 'knolo_kite_evaluate',
        description: KNOLO_KITE_EVALUATE_DESCRIPTION,
        inputSchema: z.object(kiteSchema),
        execute: async (rawInput: unknown) =>
          run(() => {
            const input = requirePlainRecord(
              rawInput,
              'knolo_kite_evaluate input'
            );
            return service.evaluateKite(kiteRequest(input), caller);
          }),
      }),
      'knolo_kite_evaluate'
    );
    tools.knolo_kite_verify = guardMastraTool(
      createTool({
        id: 'knolo_kite_verify',
        description: KNOLO_KITE_VERIFY_DESCRIPTION,
        inputSchema: z.object({ ...kiteSchema, certificate: jsonObject }),
        execute: async (rawInput: unknown) =>
          run(() => {
            const input = requirePlainRecord(
              rawInput,
              'knolo_kite_verify input'
            );
            const certificate = snapshotPlainRecord(
              readOwnProp(input, 'certificate', 'knolo_kite_verify'),
              'certificate'
            );
            return service.verifyKite(
              { ...kiteRequest(input), certificate },
              caller
            );
          }),
      }),
      'knolo_kite_verify'
    );
  }

  if (graphs.size === 0) return tools;

  tools.knolo_kar_evaluate = guardMastraTool(
    createTool({
      id: 'knolo_kar_evaluate',
      description: `Evaluate a proposition against a pinned KAR graph. ${KAR_SATISFIED_STATEMENT}`,
      inputSchema: z.object({
        mountId: z.string().min(1),
        proposition: z.string().min(1),
        plan: planSchema,
      }),
      execute: async (rawInput: unknown) =>
        run(() => {
          const input = requirePlainRecord(
            rawInput,
            'knolo_kar_evaluate input'
          );
          const mountId = readNonEmptyString(
            readOwnProp(input, 'mountId', 'knolo_kar_evaluate'),
            'mountId'
          );
          const proposition = readNonEmptyString(
            readOwnProp(input, 'proposition', 'knolo_kar_evaluate'),
            'proposition'
          );
          const plan = snapshotPlainRecord(
            readOwnProp(input, 'plan', 'knolo_kar_evaluate'),
            'plan'
          );
          return evaluateEvidence({
            service,
            graphs,
            caller,
            mountId,
            proposition,
            plan,
          });
        }),
    }),
    'knolo_kar_evaluate'
  );

  tools.knolo_kar_verify = guardMastraTool(
    createTool({
      id: 'knolo_kar_verify',
      description:
        'Verify a KAR result or dossier against the pinned image and graph.',
      inputSchema: z
        .object({
          mountId: z.string().min(1),
          proposition: z.string().min(1),
          plan: planSchema,
          result: jsonObject.optional(),
          dossier: z
            .object({
              manifest: z.unknown(),
              certificate: z.unknown(),
              evaluation: z.unknown().optional(),
              evidenceMarkdown: z.string().optional(),
            })
            .optional(),
        })
        .superRefine((value, context) => {
          const selected =
            Number(value.result !== undefined) +
            Number(value.dossier !== undefined);
          if (selected !== 1) {
            context.addIssue({
              code: 'custom',
              message: 'Provide exactly one of result or dossier.',
            });
          }
        }),
      execute: async (rawInput: unknown) =>
        run(() => {
          const input = requirePlainRecord(rawInput, 'knolo_kar_verify input');
          const mountId = readNonEmptyString(
            readOwnProp(input, 'mountId', 'knolo_kar_verify'),
            'mountId'
          );
          const proposition = readNonEmptyString(
            readOwnProp(input, 'proposition', 'knolo_kar_verify'),
            'proposition'
          );
          const plan = snapshotPlainRecord(
            readOwnProp(input, 'plan', 'knolo_kar_verify'),
            'plan'
          );
          const rawResult = readOwnProp(input, 'result', 'knolo_kar_verify');
          const result =
            rawResult === undefined
              ? undefined
              : snapshotPlainRecord(rawResult, 'result');
          const rawDossier = readOwnProp(input, 'dossier', 'knolo_kar_verify');
          let dossier:
            | {
                manifest: unknown;
                certificate: unknown;
                evaluation?: unknown;
                evidenceMarkdown?: string;
              }
            | undefined;
          if (rawDossier !== undefined) {
            const dossierRecord = requirePlainRecord(rawDossier, 'dossier');
            const manifest = snapshotValue(
              readOwnProp(dossierRecord, 'manifest', 'dossier'),
              'dossier.manifest'
            );
            const certificate = snapshotValue(
              readOwnProp(dossierRecord, 'certificate', 'dossier'),
              'dossier.certificate'
            );
            const rawEvaluation = readOwnProp(
              dossierRecord,
              'evaluation',
              'dossier'
            );
            const evaluation =
              rawEvaluation === undefined
                ? undefined
                : snapshotValue(rawEvaluation, 'dossier.evaluation');
            const rawMarkdown = readOwnProp(
              dossierRecord,
              'evidenceMarkdown',
              'dossier'
            );
            if (rawMarkdown !== undefined && typeof rawMarkdown !== 'string') {
              throw new KnoloPluginError(
                'QUERY_INVALID',
                'dossier.evidenceMarkdown must be a string.'
              );
            }
            dossier = {
              manifest,
              certificate,
              ...(evaluation === undefined ? {} : { evaluation }),
              ...(rawMarkdown === undefined
                ? {}
                : { evidenceMarkdown: rawMarkdown }),
            };
          }
          return verifyEvidence({
            service,
            graphs,
            caller,
            mountId,
            proposition,
            plan,
            ...(result === undefined ? {} : { result }),
            ...(dossier === undefined ? {} : { dossier }),
          });
        }),
    }),
    'knolo_kar_verify'
  );

  tools.knolo_cortex_verify = guardMastraTool(
    createTool({
      id: 'knolo_cortex_verify',
      description: `Verify a Cortex trace against a pinned Knowledge Image. ${CORTEX_VERIFY_STATEMENT}`,
      inputSchema: z.object({
        mountId: z.string().min(1),
        question: z.string().min(1).optional(),
        answer: jsonObject,
      }),
      execute: async (rawInput: unknown) =>
        run(() => {
          const input = requirePlainRecord(
            rawInput,
            'knolo_cortex_verify input'
          );
          const mountId = readNonEmptyString(
            readOwnProp(input, 'mountId', 'knolo_cortex_verify'),
            'mountId'
          );
          const question = readOptionalNonEmptyString(
            readOwnProp(input, 'question', 'knolo_cortex_verify'),
            'question'
          );
          const answer = snapshotPlainRecord(
            readOwnProp(input, 'answer', 'knolo_cortex_verify'),
            'answer'
          );
          return verifyCortexEvidence({
            service,
            graphs,
            caller,
            mountId,
            ...(question === undefined ? {} : { question }),
            answer,
          });
        }),
    }),
    'knolo_cortex_verify'
  );

  return tools;
}

export async function loadKnoloMastraConfigFile(
  filePath: string
): Promise<KnoloMastraConfig> {
  try {
    return await readKnoloMastraConfigFile(filePath);
  } catch (error) {
    throw toolFailure(error);
  }
}

export async function knoloMastraTools(
  input: unknown
): Promise<Record<string, MastraTool>> {
  try {
    const config = parseKnoloMastraConfig(input);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(config)
    );
    const graphs = await pinConfiguredGraphs(config, service);
    return knoloToolSet(config, service, graphs);
  } catch (error) {
    throw toolFailure(error);
  }
}
