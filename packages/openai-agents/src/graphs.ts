import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { types as utilTypes } from 'node:util';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import {
  DEFAULT_MAX_IMAGE_BYTES,
  KnoloPluginError,
  type KnoloOpenClawService,
} from '@knolo/tools';
import type { KnoloOpenAIAgentsConfig } from './config.js';

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

const SHA256_HEX = /^[0-9a-f]{64}$/;
const READ_CHUNK_BYTES = 65_536;
const MAX_ARRAY_LENGTH = 10_000;
const OPEN_NOFOLLOW_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY |
  (fsConstants.O_NONBLOCK ?? 0) |
  (fsConstants.O_NOFOLLOW ?? 0);

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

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

function safeErrorDetail(error: unknown, fallback: string): string {
  try {
    if (error instanceof KarError || error instanceof Error) {
      const msg = error.message;
      if (typeof msg === 'string' && msg.length > 0) return msg;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function safeErrorCode(error: unknown): string | undefined {
  try {
    if (error && typeof error === 'object' && 'code' in error) {
      const code = (error as { code?: unknown }).code;
      return typeof code === 'string' ? code : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph configuration property ${key} could not be read.`
    );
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
    Object.is(len, -0) ||
    len > MAX_ARRAY_LENGTH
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
    if (!Object.is(arr.length, len)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label} mutated during read.`
      );
    }
  } catch (error) {
    if (isKnoloPluginErrorSafe(error)) throw error;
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

async function readRegularGraphBounded(
  graphPath: string,
  mountId: string,
  maxImageBytes: number
): Promise<Uint8Array> {
  const linkInfo = await lstat(graphPath, { bigint: true });
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} must be a regular file and must not be a symlink.`
    );
  }
  if (linkInfo.size > BigInt(maxImageBytes)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} exceeds maxImageBytes (${maxImageBytes}).`
    );
  }
  let handle;
  try {
    handle = await open(graphPath, OPEN_NOFOLLOW_NONBLOCK_RDONLY);
  } catch (error) {
    const code = safeErrorCode(error);
    if (code === 'ELOOP' || code === 'EISDIR') {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} must be a regular file and must not be a symlink.`
      );
    }
    throw error;
  }
  try {
    const metadata = await handle.stat({ bigint: true });
    if (!metadata.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not a regular file.`
      );
    }
    if (
      linkInfo.ino !== 0n &&
      metadata.ino !== 0n &&
      (metadata.dev !== linkInfo.dev || metadata.ino !== linkInfo.ino)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} changed while opening.`
      );
    }
    if (metadata.size > BigInt(maxImageBytes)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} exceeds maxImageBytes (${maxImageBytes}).`
      );
    }
    const chunkSize =
      maxImageBytes >= READ_CHUNK_BYTES ? READ_CHUNK_BYTES : maxImageBytes + 1;
    const scratch = new Uint8Array(chunkSize);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const remaining = maxImageBytes - total;
      const want = remaining >= chunkSize ? chunkSize : remaining + 1;
      const { bytesRead } = await handle.read(scratch, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxImageBytes) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph for ${mountId} exceeds maxImageBytes (${maxImageBytes}).`
        );
      }
      const owned = new Uint8Array(bytesRead);
      owned.set(scratch.subarray(0, bytesRead));
      chunks.push(owned);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    await handle.close();
  }
}

export async function pinConfiguredGraphs(
  config: KnoloOpenAIAgentsConfig,
  service: KnoloOpenClawService,
  agentId?: string
): Promise<Map<string, PinnedKarGraph>> {
  if (!isPlainRecord(config) || hasOwnProtoKeySafe(config)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR graph config must be a plain object.'
    );
  }
  let readAuthorizedMount:
    ((mountId: string, options: { agentId: string }) => unknown) | undefined;
  if (service !== null && typeof service === 'object') {
    try {
      const candidate = (service as { readAuthorizedMount?: unknown })
        .readAuthorizedMount;
      if (typeof candidate === 'function') {
        readAuthorizedMount = candidate as (
          mountId: string,
          options: { agentId: string }
        ) => unknown;
      }
    } catch {
      readAuthorizedMount = undefined;
    }
  }
  if (!readAuthorizedMount) {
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
  const rawMaxImageBytes = ownProp(config, 'maxImageBytes');
  const maxImageBytes =
    rawMaxImageBytes === undefined ? DEFAULT_MAX_IMAGE_BYTES : rawMaxImageBytes;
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
  const seenMountIds = new Set<string>();
  for (const rawMount of rawMounts) {
    if (!isPlainRecord(rawMount) || hasOwnProtoKeySafe(rawMount)) {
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
    if (seenMountIds.has(mountId)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Duplicate KAR graph mount id: ${mountId}.`
      );
    }
    seenMountIds.add(mountId);
    const rawKar = ownProp(rawMount, 'kar');
    if (rawKar === undefined) continue;
    if (!isPlainRecord(rawKar) || hasOwnProtoKeySafe(rawKar)) {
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
      if (
        typeof entry !== 'string' ||
        entry.trim().length === 0 ||
        entry.includes('\0')
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph mount agents for ${mountId} must contain non-empty strings.`
        );
      }
      agents.push(entry);
    }
    if (!agents.includes(resolvedAgentId)) continue;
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
    let authorizedImage: Uint8Array;
    try {
      const authorized = REFLECT_APPLY(readAuthorizedMount, service, [
        mountId,
        { agentId: resolvedAgentId },
      ]);
      if (
        authorized === null ||
        typeof authorized !== 'object' ||
        !REFLECT_APPLY(HAS_OWN, authorized as object, ['image'])
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph mount ${mountId} did not return a valid image.`
        );
      }
      authorizedImage = (authorized as { image: Uint8Array }).image;
    } catch (error) {
      if (isKnoloPluginErrorSafe(error)) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not authorize KAR graph mount ${mountId}: ${safeErrorDetail(
          error,
          'unknown error'
        )}`
      );
    }
    let bytes: Uint8Array;
    try {
      bytes = await readRegularGraphBounded(graphPath, mountId, maxImageBytes);
    } catch (error) {
      if (isKnoloPluginErrorSafe(error)) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read KAR graph for ${mountId}: ${safeErrorDetail(
          error,
          'unknown error'
        )}`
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
      const session = createKarSession({ image: authorizedImage, graph });
      pinned.set(mountId, {
        mountId,
        graph,
        graphSha256,
        session,
      });
    } catch (error) {
      const detail = safeErrorDetail(error, 'KAR graph is not bound.');
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not bound to the pinned image: ${detail}`
      );
    }
  }
  return pinned;
}
