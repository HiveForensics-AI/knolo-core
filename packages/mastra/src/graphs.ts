import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { types } from 'node:util';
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
const READ_CHUNK_BYTES = 65536;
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
const WEAK_PROBE: object = {};

function hasBuiltinBrand(value: object): boolean {
  try {
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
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
    Object.is(len, -0)
  ) {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} has invalid length.`);
  }
  const out: unknown[] = [];
  try {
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
    const chunkSize = Math.min(READ_CHUNK_BYTES, maxImageBytes + 1);
    const scratch = new Uint8Array(chunkSize);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const want = Math.min(chunkSize, maxImageBytes - total + 1);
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
