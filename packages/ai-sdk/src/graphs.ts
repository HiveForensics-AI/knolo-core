import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { types } from 'node:util';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloAiSdkConfig } from './config.js';

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

const SHA256_HEX = /^[0-9a-f]{64}$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = (
  OBJ_GET_PROTO([][Symbol.iterator]()) as { next?: () => unknown } | null
)?.next;
const STRING_ITER_NEXT = (
  OBJ_GET_PROTO(''[Symbol.iterator]()) as { next?: () => unknown } | null
)?.next;
const REGEXP_ITER_NEXT = (
  OBJ_GET_PROTO('a'.matchAll(/a/g)) as { next?: () => unknown } | null
)?.next;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: object }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: unknown[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [{}]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function isKnoloPluginError(error: unknown): error is KnoloPluginError {
  try {
    return error instanceof KnoloPluginError;
  } catch {
    return false;
  }
}

function safeErrorMessage(error: unknown, fallback: string): string {
  try {
    if (
      error instanceof KarError ||
      error instanceof Error ||
      (error && typeof error === 'object' && types.isNativeError(error))
    ) {
      const msg = (error as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.length > 0) return msg;
    }
  } catch {
    // Fall through to safe fallback.
  }
  return fallback;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isGeneratorObject(value) ||
      types.isExternal(value)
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} could not be read.`);
  }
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
  const out: unknown[] = [];
  try {
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, arr, [0]) ||
        !REFLECT_APPLY(HAS_OWN, arr, [len - 1]))
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label} must not be sparse.`
      );
    }
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `${label} must not be sparse.`
        );
      }
      out.push(arr[i]);
    }
    if (arr.length !== len) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label} mutated during read.`
      );
    }
  } catch (error) {
    if (isKnoloPluginError(error)) throw error;
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  return out;
}

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      if (REFLECT_APPLY(HAS_OWN, current, ['__proto__'])) return true;
      if (ARRAY_IS_ARRAY(current)) {
        const len = current.length;
        if (
          typeof len !== 'number' ||
          !Number.isSafeInteger(len) ||
          len < 0 ||
          Object.is(len, -0)
        ) {
          return true;
        }
      }
      const record = current as Record<string, unknown>;
      for (const key of Object.keys(record)) {
        if (key === '__proto__') return true;
        stack.push(record[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

export async function pinConfiguredGraphs(
  config: KnoloAiSdkConfig,
  service: KnoloOpenClawService,
  agentId?: string
): Promise<Map<string, PinnedKarGraph>> {
  if (!isPlainRecord(config)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph config must be a plain object.'
    );
  }
  let readAuthorizedMount: unknown;
  try {
    readAuthorizedMount =
      service && typeof service === 'object'
        ? (service as { readAuthorizedMount?: unknown }).readAuthorizedMount
        : undefined;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph service is invalid.'
    );
  }
  if (typeof readAuthorizedMount !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph service is invalid.'
    );
  }
  const resolvedAgentId =
    agentId === undefined
      ? ownProp(config, 'agentId', 'KAR graph agentId')
      : agentId;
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
  const maxImageBytes = ownProp(
    config,
    'maxImageBytes',
    'KAR graph maxImageBytes'
  );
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
    ownProp(config, 'mounts', 'KAR graph mounts'),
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
    const mountId = ownProp(rawMount, 'id', 'KAR graph mount id');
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
    const rawKar = ownProp(rawMount, 'kar', `KAR graph config for ${mountId}`);
    if (rawKar === undefined || rawKar === null) continue;
    if (!isPlainRecord(rawKar)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph configuration for ${mountId} must be a plain object.`
      );
    }
    const rawAgents = snapshotDenseArray(
      ownProp(rawMount, 'agents', `KAR graph mount agents for ${mountId}`),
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
    const graphPath = ownProp(
      rawKar,
      'graphPath',
      `KAR graph path for ${mountId}`
    );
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
    const expectedGraphSha256 = ownProp(
      rawKar,
      'graphSha256',
      `KAR graph SHA-256 pin for ${mountId}`
    );
    if (
      typeof expectedGraphSha256 !== 'string' ||
      !SHA256_HEX.test(expectedGraphSha256)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph SHA-256 pin for ${mountId} must be a 64-character lowercase hex digest.`
      );
    }
    const authorized = REFLECT_APPLY(
      readAuthorizedMount as KnoloOpenClawService['readAuthorizedMount'],
      service,
      [mountId, { agentId: resolvedAgentId }]
    );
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
        const chunks: Uint8Array[] = [];
        let total = 0;
        const scratch = new Uint8Array(65536);
        while (true) {
          const remaining = maxImageBytes - total;
          const want = Math.min(scratch.byteLength, remaining + 1);
          const { bytesRead } = await handle.read(scratch, 0, want, null);
          if (bytesRead === 0) break;
          total += bytesRead;
          if (total > maxImageBytes) {
            throw new KnoloPluginError(
              'IMAGE_INVALID',
              `KAR graph for ${mountId} exceeds maxImageBytes (${maxImageBytes}).`
            );
          }
          const copy = new Uint8Array(bytesRead);
          copy.set(scratch.subarray(0, bytesRead));
          chunks.push(copy);
        }
        bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (isKnoloPluginError(error)) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read KAR graph for ${mountId}: ${safeErrorMessage(
          error,
          'unknown error'
        )}`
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
      const detail = safeErrorMessage(error, 'KAR graph is not bound.');
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not bound to the pinned image: ${detail}`
      );
    }
  }
  return pinned;
}
