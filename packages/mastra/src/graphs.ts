import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloMastraConfig } from './config.js';

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

const SHA256_HEX = /^[0-9a-f]{64}$/;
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
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function snapshotDenseArray(value: unknown, label: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  if (!isArr) {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  const arr = value as unknown[];
  let len: number;
  try {
    len = arr.length;
  } catch {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} has invalid length.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} has invalid length.`);
  }
  const out = new Array<unknown>(len);
  try {
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `${label} must not be sparse.`
        );
      }
      out[i] = arr[i];
    }
    if (arr.length !== len) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label} mutated during read.`
      );
    }
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  return out;
}

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    try {
      if (ARRAY_IS_ARRAY(current)) {
        for (let i = 0; i < current.length; i += 1) {
          stack.push(current[i]);
        }
        continue;
      }
      if (REFLECT_APPLY(HAS_OWN, current, ['__proto__'])) return true;
      for (const key of Object.keys(current as Record<string, unknown>)) {
        stack.push((current as Record<string, unknown>)[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

export async function pinConfiguredGraphs(
  config: KnoloMastraConfig,
  service: KnoloOpenClawService,
  agentId?: string
): Promise<Map<string, PinnedKarGraph>> {
  if (!isPlainRecord(config)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph config must be a plain object.'
    );
  }
  if (
    !service ||
    typeof service !== 'object' ||
    typeof (service as { readAuthorizedMount?: unknown })
      .readAuthorizedMount !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph service is invalid.'
    );
  }
  const resolvedAgentId =
    agentId === undefined ? ownProp(config, 'agentId') : agentId;
  if (
    typeof resolvedAgentId !== 'string' ||
    resolvedAgentId.trim().length === 0 ||
    resolvedAgentId.includes('\0')
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph agentId must be a non-empty string.'
    );
  }
  const maxImageBytes = ownProp(config, 'maxImageBytes');
  if (
    typeof maxImageBytes !== 'number' ||
    !Number.isSafeInteger(maxImageBytes) ||
    Object.is(maxImageBytes, -0) ||
    maxImageBytes < 1
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph maxImageBytes must be a positive safe integer.'
    );
  }
  const rawMounts = snapshotDenseArray(
    ownProp(config, 'mounts'),
    'KAR graph mounts'
  );
  const pinned = new Map<string, PinnedKarGraph>();
  for (const rawMount of rawMounts) {
    if (!isPlainRecord(rawMount)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'KAR graph mount entry must be a plain object.'
      );
    }
    const mountId = ownProp(rawMount, 'id');
    if (
      typeof mountId !== 'string' ||
      mountId.trim().length === 0 ||
      mountId.includes('\0')
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'KAR graph mount id must be a non-empty string.'
      );
    }
    const rawKar = ownProp(rawMount, 'kar');
    if (rawKar === undefined || rawKar === null) continue;
    if (!isPlainRecord(rawKar)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph configuration for ${mountId} must be a plain object.`
      );
    }
    const rawAgents = snapshotDenseArray(
      ownProp(rawMount, 'agents'),
      `KAR graph mount agents for ${mountId}`
    );
    const agents: string[] = [];
    for (const entry of rawAgents) {
      if (typeof entry !== 'string' || entry.trim().length === 0) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph mount agents for ${mountId} must contain non-empty strings.`
        );
      }
      agents.push(entry);
    }
    if (!agents.includes(resolvedAgentId)) continue;
    if (pinned.has(mountId)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Duplicate KAR graph mount id: ${mountId}.`
      );
    }
    const graphPath = ownProp(rawKar, 'graphPath');
    if (
      typeof graphPath !== 'string' ||
      graphPath.trim().length === 0 ||
      graphPath.includes('\0')
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph path for ${mountId} must be a non-empty string.`
      );
    }
    const expectedGraphSha256 = ownProp(rawKar, 'graphSha256');
    if (
      typeof expectedGraphSha256 !== 'string' ||
      !SHA256_HEX.test(expectedGraphSha256)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph SHA-256 pin for ${mountId} must be a 64-character lowercase hex digest.`
      );
    }
    const authorized = service.readAuthorizedMount(mountId, {
      agentId: resolvedAgentId,
    });
    let bytes: Uint8Array;
    try {
      const handle = await open(graphPath, 'r');
      try {
        const metadata = await handle.stat({ bigint: true });
        if (!metadata.isFile()) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `KAR graph for ${mountId} is not a regular file.`
          );
        }
        if (metadata.size > BigInt(maxImageBytes)) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `KAR graph for ${mountId} exceeds maxImageBytes (${maxImageBytes}).`
          );
        }
        bytes = new Uint8Array(await handle.readFile());
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read KAR graph for ${mountId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
    if (bytes.byteLength > maxImageBytes) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} exceeds maxImageBytes (${maxImageBytes}).`
      );
    }
    const graphSha256 = createHash('sha256').update(bytes).digest('hex');
    if (graphSha256 !== expectedGraphSha256) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} does not match its SHA-256 pin.`
      );
    }
    let graph: unknown;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      graph = JSON.parse(text) as unknown;
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not valid JSON.`
      );
    }
    if (!isPlainRecord(graph) || hasOwnProtoKey(graph)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} must be a plain JSON object without __proto__ keys.`
      );
    }
    try {
      const session = createKarSession({ image: authorized.image, graph });
      pinned.set(mountId, {
        mountId,
        graph,
        graphSha256,
        session,
      });
    } catch (error) {
      const detail =
        error instanceof KarError || error instanceof Error
          ? error.message
          : 'KAR graph is not bound.';
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not bound to the pinned image: ${detail}`
      );
    }
  }
  return pinned;
}
