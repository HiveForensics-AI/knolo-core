import { types } from 'node:util';
import { verifyCortexAnswer } from '@knolo/core/cortex';
import { evaluateKar, verifyKar, verifyKarDossier } from '@knolo/core/kar';
import {
  KnoloPluginError,
  type KnoloCaller,
  type KnoloOpenClawService,
} from '@knolo/tools';
import type { PinnedKarGraph } from './graphs.js';

export const MAX_KAR_PLAN_BYTES = 65536;
export const MAX_KAR_TEXT_BYTES = 65536;
export const MAX_IDENTIFIER_BYTES = 1024;
export const MAX_OBJECT_ID_BYTES = 4096;
export const MAX_VERIFICATION_PAYLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_JSON_DEPTH = 128;
export const MAX_JSON_NODES = 262_144;
export const KAR_SATISFIED_STATEMENT =
  'SATISFIED means evidence requirements were met. It does not mean a claim is proven.';
export const CORTEX_VERIFY_STATEMENT =
  'Verification checks that the trace matches the image. It does not mean the answer is true.';

const MAX_KEY_PREVIEW_CHARS = 64;
const DOSSIER_KEYS = new Set([
  'manifest',
  'certificate',
  'evaluation',
  'evidenceMarkdown',
]);

function escapeControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      code <= 0x1f ||
      (code >= 0x7f && code <= 0x9f) ||
      code === 0x2028 ||
      code === 0x2029
    ) {
      out += `\\u${code.toString(16).padStart(4, '0')}`;
    } else {
      out += value[i];
    }
  }
  return out;
}

export function formatKeyPreview(key: string): string {
  if (key.length <= MAX_KEY_PREVIEW_CHARS) {
    return escapeControlChars(key);
  }
  let end = MAX_KEY_PREVIEW_CHARS;
  const lastCodeUnit = key.charCodeAt(end - 1);
  const nextCodeUnit = key.charCodeAt(end);
  if (
    lastCodeUnit >= 0xd800 &&
    lastCodeUnit <= 0xdbff &&
    nextCodeUnit >= 0xdc00 &&
    nextCodeUnit <= 0xdfff
  ) {
    end -= 1;
  }
  return `${escapeControlChars(key.slice(0, end))}...`;
}

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_BIGINT_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

export function isPlainJsonObject(
  value: unknown
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  let proto: unknown;
  try {
    if (types.isProxy(value) || ARRAY_IS_ARRAY(value)) {
      return false;
    }
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  return !hasExoticBrand(value);
}

function hasUnsafeToJson(value: object): boolean {
  let current: object | null = value;
  while (current !== null) {
    if (types.isProxy(current)) return true;
    const desc = Object.getOwnPropertyDescriptor(current, 'toJSON');
    if (
      desc !== undefined &&
      (desc.get !== undefined ||
        desc.set !== undefined ||
        typeof desc.value === 'function')
    ) {
      return true;
    }
    current = Object.getPrototypeOf(current) as object | null;
  }
  return false;
}

function readOwnDataProperty(
  record: object,
  key: string,
  label: string
): unknown {
  if (types.isProxy(record)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  const desc = Object.getOwnPropertyDescriptor(record, key);
  if (desc === undefined) return undefined;
  if (!desc.enumerable || desc.get !== undefined || desc.set !== undefined) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must contain only plain JSON values.`
    );
  }
  return desc.value;
}

function assertValidMaxBytes(name: string, maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} size limit is invalid.`
    );
  }
}

export function assertTextSize(
  name: string,
  value: unknown,
  maxBytes = MAX_KAR_TEXT_BYTES
): void {
  assertValidMaxBytes(name, maxBytes);
  if (typeof value !== 'string') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} must be a string.`);
  }
  if (value.length > maxBytes || Buffer.byteLength(value, 'utf8') > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
}

function requireOwnText(
  input: Record<string, unknown>,
  field: string,
  label: string,
  maxBytes: number
): string {
  const value = readOwnDataProperty(input, field, label);
  assertTextSize(label, value, maxBytes);
  if ((value as string).length === 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${field} must be a non-empty string.`
    );
  }
  return value as string;
}

export function assertSafeJsonStructure(
  name: string,
  root: unknown,
  maxBytes?: number
): void {
  if (maxBytes !== undefined) {
    assertValidMaxBytes(name, maxBytes);
  }
  const ancestors = new Set<object>();
  let minBytes = 0;
  let visitedNodes = 0;
  const maxNodes =
    maxBytes !== undefined ? Math.max(maxBytes, 65536) * 4 : MAX_JSON_NODES;

  function addMinBytes(delta: number): void {
    if (maxBytes === undefined) return;
    minBytes += delta;
    if (minBytes > maxBytes) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} exceeds ${maxBytes} UTF-8 bytes.`
      );
    }
  }

  function countNodes(delta = 1): void {
    visitedNodes += delta;
    if (visitedNodes > maxNodes) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        maxBytes !== undefined
          ? `${name} exceeds ${maxBytes} UTF-8 bytes.`
          : `${name} exceeds maximum JSON complexity.`
      );
    }
  }

  function visit(value: unknown, depth: number): void {
    if (depth > MAX_JSON_DEPTH) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} exceeds maximum nesting depth.`
      );
    }
    countNodes(1);
    if (value === null || typeof value === 'boolean') {
      addMinBytes(1);
      return;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${name} must contain only finite JSON numbers.`
        );
      }
      addMinBytes(1);
      return;
    }
    if (typeof value === 'string') {
      addMinBytes(value.length + 2);
      return;
    }
    if (typeof value !== 'object') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must contain only valid JSON values.`
      );
    }
    if (types.isProxy(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must contain only plain JSON objects and arrays.`
      );
    }
    if (ancestors.has(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must be a JSON object.`
      );
    }
    if (Object.hasOwn(value, '__proto__')) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must not contain __proto__ keys.`
      );
    }
    if (hasUnsafeToJson(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must contain only plain JSON values.`
      );
    }
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        if (Object.getPrototypeOf(value) !== Array.prototype) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must contain only plain JSON objects and arrays.`
          );
        }
        if (Object.getOwnPropertySymbols(value).length > 0) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must contain only plain JSON objects and arrays.`
          );
        }
        addMinBytes(2);
        if (value.length > 1) addMinBytes(value.length - 1);
        if (visitedNodes + value.length > maxNodes) {
          countNodes(value.length);
        }
        const ownNames = Object.getOwnPropertyNames(value);
        if (ownNames.length < value.length + 1) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must not contain sparse arrays.`
          );
        }
        if (ownNames.length > value.length + 1) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must contain only plain JSON objects and arrays.`
          );
        }
        for (let index = 0; index < value.length; index += 1) {
          const desc = Object.getOwnPropertyDescriptor(value, index);
          if (desc === undefined) {
            throw new KnoloPluginError(
              'QUERY_INVALID',
              `${name} must not contain sparse arrays.`
            );
          }
          if (
            !desc.enumerable ||
            desc.get !== undefined ||
            desc.set !== undefined
          ) {
            throw new KnoloPluginError(
              'QUERY_INVALID',
              `${name} must contain only plain JSON values.`
            );
          }
          visit(desc.value, depth + 1);
        }
        return;
      }
      if (!isPlainJsonObject(value)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${name} must contain only plain JSON objects and arrays.`
        );
      }
      addMinBytes(2);
      const ownKeys = Reflect.ownKeys(value);
      if (visitedNodes + ownKeys.length > maxNodes) {
        countNodes(ownKeys.length);
      }
      let emitted = 0;
      for (const key of ownKeys) {
        countNodes(1);
        if (typeof key !== 'string') {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must contain only plain JSON objects and arrays.`
          );
        }
        if (key === '__proto__') {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must not contain __proto__ keys.`
          );
        }
        const desc = Object.getOwnPropertyDescriptor(value, key);
        if (
          desc === undefined ||
          !desc.enumerable ||
          desc.get !== undefined ||
          desc.set !== undefined
        ) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must contain only plain JSON values.`
          );
        }
        const child = desc.value;
        if (child === undefined) {
          if (emitted > 0) addMinBytes(1);
          emitted += 1;
          addMinBytes(key.length + 7);
          continue;
        }
        if (
          typeof child === 'function' ||
          typeof child === 'symbol' ||
          typeof child === 'bigint'
        ) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${name} must contain only valid JSON values.`
          );
        }
        if (emitted > 0) addMinBytes(1);
        emitted += 1;
        addMinBytes(key.length + 3);
        visit(child, depth + 1);
      }
    } finally {
      ancestors.delete(value);
    }
  }

  visit(root, 0);
}

function serializeBoundedJsonObject(
  name: string,
  value: unknown,
  maxBytes: number
): string {
  assertValidMaxBytes(name, maxBytes);
  if (!isPlainJsonObject(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} must be a JSON object.`
    );
  }
  let encoded: string;
  try {
    assertSafeJsonStructure(name, value, maxBytes);
    const serialized = JSON.stringify(value);
    if (typeof serialized !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must be a JSON object.`
      );
    }
    encoded = serialized;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} must be a JSON object.`
    );
  }
  if (Buffer.byteLength(encoded, 'utf8') > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
  return encoded;
}

export function assertJsonSize(
  name: string,
  value: unknown,
  maxBytes: number
): void {
  serializeBoundedJsonObject(name, value, maxBytes);
}

export function sanitizeJsonObject(
  name: string,
  value: unknown,
  maxBytes: number
): Record<string, unknown> {
  const encoded = serializeBoundedJsonObject(name, value, maxBytes);
  return JSON.parse(encoded) as Record<string, unknown>;
}

export function assertPlanSize(plan: unknown): void {
  assertJsonSize('KAR plan', plan, MAX_KAR_PLAN_BYTES);
}

export function requireGraph(
  graphs: ReadonlyMap<string, PinnedKarGraph>,
  mountId: string
): PinnedKarGraph {
  const pinned = graphs.get(mountId);
  if (!pinned) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Mount ${mountId} has no pinned KAR graph.`
    );
  }
  return pinned;
}

function assertGraphMatchesMount(
  pinned: PinnedKarGraph,
  mount: { id: string; stateRoot: string }
): void {
  if (pinned.mountId !== mount.id) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Pinned KAR graph does not match mount ${mount.id}.`
    );
  }
  const sessionStateRoot = pinned.session?.image?.stateRoot;
  if (
    typeof sessionStateRoot !== 'string' ||
    sessionStateRoot !== mount.stateRoot
  ) {
    throw new KnoloPluginError(
      'STATE_ROOT_MISMATCH',
      `Pinned KAR graph for ${mount.id} does not match the mounted image state root.`
    );
  }
}

// A trace from a session with a bound graph has knowledgeRoot in its image
// identity, even when no KAR evaluation ran. It verifies only with the graph.
function bindsGraph(answer: unknown): boolean {
  if (!isPlainJsonObject(answer)) return false;
  if (
    Object.hasOwn(answer, 'karEvaluations') &&
    Array.isArray(answer.karEvaluations) &&
    answer.karEvaluations.length > 0
  ) {
    return true;
  }
  if (!Object.hasOwn(answer, 'image') || !isPlainJsonObject(answer.image)) {
    return false;
  }
  return (
    Object.hasOwn(answer.image, 'knowledgeRoot') &&
    typeof answer.image.knowledgeRoot === 'string'
  );
}

function questionOf(answer: unknown, supplied: string | undefined): string {
  if (supplied !== undefined) return supplied;
  if (
    isPlainJsonObject(answer) &&
    Object.hasOwn(answer, 'question') &&
    typeof answer.question === 'string'
  ) {
    return answer.question;
  }
  return '';
}

type NormalizedDossier = {
  manifest: unknown;
  certificate: unknown;
  evaluation?: unknown;
  evidenceMarkdown?: string;
};

export function readClosedJsonRecord(
  input: unknown,
  label: string,
  allowedKeys: ReadonlySet<string>,
  kind: 'argument' | 'field' = 'argument'
): Record<string, unknown> {
  if (types.isProxy(input) || !isPlainJsonObject(input)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  if (hasUnsafeToJson(input)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must contain only plain JSON values.`
    );
  }
  const snapshot: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must contain only plain JSON objects and arrays.`
      );
    }
    if (key === '__proto__') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        kind === 'field'
          ? `${label} must not contain __proto__ keys.`
          : `${label} contains unexpected argument "__proto__".`
      );
    }
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (
      desc === undefined ||
      !desc.enumerable ||
      desc.get !== undefined ||
      desc.set !== undefined
    ) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must contain only plain JSON values.`
      );
    }
    if (!allowedKeys.has(key)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} contains unexpected ${kind} "${formatKeyPreview(key)}".`
      );
    }
    snapshot[key] = desc.value;
  }
  return snapshot;
}

function normalizeDossier(raw: unknown): NormalizedDossier {
  readClosedJsonRecord(raw, 'dossier', DOSSIER_KEYS, 'field');
  const snapshot = sanitizeJsonObject(
    'KAR dossier',
    raw,
    MAX_VERIFICATION_PAYLOAD_BYTES
  );
  const manifest = Object.hasOwn(snapshot, 'manifest')
    ? snapshot.manifest
    : undefined;
  if (manifest === undefined) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'dossier.manifest is required.'
    );
  }
  const certificate = Object.hasOwn(snapshot, 'certificate')
    ? snapshot.certificate
    : undefined;
  if (certificate === undefined) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'dossier.certificate is required.'
    );
  }
  const evaluation = Object.hasOwn(snapshot, 'evaluation')
    ? snapshot.evaluation
    : undefined;
  const hasEvaluation = evaluation !== undefined && evaluation !== null;
  const evidenceMarkdown = Object.hasOwn(snapshot, 'evidenceMarkdown')
    ? snapshot.evidenceMarkdown
    : undefined;
  const hasMarkdown =
    evidenceMarkdown !== undefined && evidenceMarkdown !== null;
  if (hasMarkdown && typeof evidenceMarkdown !== 'string') {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'dossier.evidenceMarkdown must be a string.'
    );
  }
  return {
    manifest,
    certificate,
    ...(hasEvaluation ? { evaluation } : {}),
    ...(hasMarkdown ? { evidenceMarkdown } : {}),
  };
}

export async function evaluateEvidence(input: {
  service: KnoloOpenClawService;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  caller: KnoloCaller;
  mountId: string;
  proposition: string;
  plan: unknown;
}) {
  const inputRecord = input as unknown as Record<string, unknown>;
  const mountId = requireOwnText(
    inputRecord,
    'mountId',
    'mountId',
    MAX_IDENTIFIER_BYTES
  );
  const proposition = requireOwnText(
    inputRecord,
    'proposition',
    'KAR proposition',
    MAX_KAR_TEXT_BYTES
  );
  const rawPlan = readOwnDataProperty(inputRecord, 'plan', 'KAR plan');
  const plan = sanitizeJsonObject('KAR plan', rawPlan, MAX_KAR_PLAN_BYTES);
  const mount = input.service.readAuthorizedMount(mountId, input.caller);
  const pinned = requireGraph(input.graphs, mountId);
  assertGraphMatchesMount(pinned, mount);
  const evaluation = evaluateKar(pinned.session, {
    proposition,
    plan,
  });
  const receipt = await input.service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller: input.caller,
    tool: 'knolo_kar_evaluate',
    graphSha256: pinned.graphSha256,
    outcome: {
      status: evaluation.status,
      ...(evaluation.code ? { code: evaluation.code } : {}),
      roots: evaluation.certificate.roots,
    },
  });
  return {
    status: evaluation.status,
    code: evaluation.code,
    evidenceIds: evaluation.selectedEvidence.map((item) => item.id),
    roots: evaluation.certificate.roots,
    statement: KAR_SATISFIED_STATEMENT,
    receiptId: receipt.receiptId,
  };
}

export async function verifyEvidence(input: {
  service: KnoloOpenClawService;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  caller: KnoloCaller;
  mountId: string;
  proposition: string;
  plan: unknown;
  result?: Record<string, unknown>;
  dossier?: {
    manifest: unknown;
    certificate: unknown;
    evaluation?: unknown;
    evidenceMarkdown?: string;
  };
}) {
  const inputRecord = input as unknown as Record<string, unknown>;
  const mountId = requireOwnText(
    inputRecord,
    'mountId',
    'mountId',
    MAX_IDENTIFIER_BYTES
  );
  const proposition = requireOwnText(
    inputRecord,
    'proposition',
    'KAR proposition',
    MAX_KAR_TEXT_BYTES
  );
  const rawPlan = readOwnDataProperty(inputRecord, 'plan', 'KAR plan');
  const plan = sanitizeJsonObject('KAR plan', rawPlan, MAX_KAR_PLAN_BYTES);
  const rawResult = readOwnDataProperty(inputRecord, 'result', 'KAR result');
  const rawDossier = readOwnDataProperty(inputRecord, 'dossier', 'KAR dossier');
  if ((rawResult === undefined) === (rawDossier === undefined)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Provide exactly one of result or dossier.'
    );
  }
  const result =
    rawResult === undefined
      ? undefined
      : sanitizeJsonObject(
          'KAR result',
          rawResult,
          MAX_VERIFICATION_PAYLOAD_BYTES
        );
  const dossier =
    rawDossier === undefined ? undefined : normalizeDossier(rawDossier);
  const mount = input.service.readAuthorizedMount(mountId, input.caller);
  const pinned = requireGraph(input.graphs, mountId);
  assertGraphMatchesMount(pinned, mount);
  const verdict = dossier
    ? verifyKarDossier({
        image: mount.image,
        graph: pinned.graph,
        plan,
        proposition,
        manifest: dossier.manifest,
        certificate: dossier.certificate,
        ...(dossier.evaluation === undefined
          ? {}
          : { evaluation: dossier.evaluation }),
        ...(dossier.evidenceMarkdown === undefined
          ? {}
          : { evidenceMarkdown: dossier.evidenceMarkdown }),
      })
    : verifyKar({
        image: mount.image,
        graph: pinned.graph,
        proposition,
        plan,
        result,
      });
  const receipt = await input.service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller: input.caller,
    tool: 'knolo_kar_verify',
    graphSha256: pinned.graphSha256,
    outcome: {
      ok: verdict.ok,
      code: verdict.code,
      ...(verdict.status ? { status: verdict.status } : {}),
    },
  });
  return {
    ok: verdict.ok,
    code: verdict.code,
    reason: verdict.reason,
    receiptId: receipt.receiptId,
  };
}

export async function verifyCortexEvidence(input: {
  service: KnoloOpenClawService;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  caller: KnoloCaller;
  mountId: string;
  question?: string;
  answer: Record<string, unknown>;
}) {
  const inputRecord = input as unknown as Record<string, unknown>;
  const mountId = requireOwnText(
    inputRecord,
    'mountId',
    'mountId',
    MAX_IDENTIFIER_BYTES
  );
  const rawAnswer = readOwnDataProperty(inputRecord, 'answer', 'Cortex answer');
  const answer = sanitizeJsonObject(
    'Cortex answer',
    rawAnswer,
    MAX_VERIFICATION_PAYLOAD_BYTES
  );
  const suppliedQuestion = readOwnDataProperty(
    inputRecord,
    'question',
    'Cortex question'
  );
  if (suppliedQuestion !== undefined) {
    assertTextSize('Cortex question', suppliedQuestion);
    if ((suppliedQuestion as string).length === 0) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'question must be a non-empty string.'
      );
    }
  }
  const resolvedQuestion = questionOf(
    answer,
    suppliedQuestion as string | undefined
  );
  assertTextSize('Cortex question', resolvedQuestion);
  const mount = input.service.readAuthorizedMount(mountId, input.caller);
  const pinned = input.graphs.get(mountId);
  const usedGraph = bindsGraph(answer) ? pinned : undefined;
  if (usedGraph) {
    assertGraphMatchesMount(usedGraph, mount);
  }
  const verdict = await verifyCortexAnswer({
    image: mount.image.bytes,
    question: resolvedQuestion,
    result: answer,
    ...(usedGraph ? { graph: usedGraph.graph } : {}),
  });
  const receipt = await input.service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller: input.caller,
    tool: 'knolo_cortex_verify',
    graphSha256: usedGraph ? usedGraph.graphSha256 : null,
    outcome: verdict.ok
      ? {
          ok: true,
          roots: {
            traceRoot: verdict.traceRoot,
            answerRoot: verdict.answerRoot,
            evidenceRoot: verdict.evidenceRoot,
          },
        }
      : { ok: false, code: verdict.code },
  });
  return {
    ok: verdict.ok,
    ...(verdict.ok
      ? {
          traceRoot: verdict.traceRoot,
          answerRoot: verdict.answerRoot,
          evidenceRoot: verdict.evidenceRoot,
        }
      : { code: verdict.code, message: verdict.message }),
    statement: CORTEX_VERIFY_STATEMENT,
    receiptId: receipt.receiptId,
  };
}
