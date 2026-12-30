import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { types as NODE_UTIL_TYPES } from 'node:util';
import {
  KNOLO_SEARCH_DESCRIPTION,
  KnoloOpenClawService,
  KnoloPluginError,
} from '../../packages/knolo-tools/dist/index.js';

export const KNOLO_COPILOTKIT_TOOL_NAMES = Object.freeze([
  'knolo_search',
  'knolo_get',
  'knolo_verify',
  'knolo_status',
]);

const SHA256_HEX = /^[0-9a-f]{64}$/;
const STATE_ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;
const QUERY_RECEIPT_ID = /^qr_[a-f0-9]{24}$/;
const MAX_MOUNTS = 64;
const MAX_STRING_LIST = 256;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};

function protoGetter(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

function protoMethod(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  const fn = ctor.prototype[prop];
  return typeof fn === 'function' ? fn : undefined;
}

function intlProbe(ctorName, prop) {
  const intl = globalThis.Intl;
  const ctor = intl && intl[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  const desc = Object.getOwnPropertyDescriptor(ctor.prototype, prop);
  if (desc && typeof desc.get === 'function') return desc.get;
  return typeof ctor.prototype[prop] === 'function'
    ? ctor.prototype[prop]
    : undefined;
}

const WEB_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const factories = [
    () => new EventTarget(),
    () => new Event('x'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['']),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Headers(),
    () => new FormData(),
    () => new Response(),
    () => new Request('https://example.test'),
  ];
  for (const make of factories) {
    try {
      for (const sym of Object.getOwnPropertySymbols(make())) syms.add(sym);
    } catch {
      /* unavailable in runtime */
    }
  }
  return [...syms];
})();

const EXTRA_BRAND_PROBES = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('Event', 'type'), []],
  [protoGetter('WritableStream', 'locked'), []],
  [protoGetter('TransformStream', 'readable'), []],
  [protoMethod('Headers', 'has'), ['x']],
  ...(() => {
    const out = [];
    if (typeof Headers === 'function' && Headers.prototype) {
      for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
        const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
        if (desc && typeof desc.get === 'function') {
          let rejectsPlain = false;
          try {
            REFLECT_APPLY(desc.get, SENTINEL_OBJ, []);
          } catch {
            rejectsPlain = true;
          }
          if (rejectsPlain) out.push([desc.get, []]);
        }
      }
    }
    return out;
  })(),
  [protoMethod('FormData', 'has'), ['x']],
  [protoGetter('Response', 'status'), []],
  [protoGetter('Request', 'url'), []],
  [intlProbe('Collator', 'resolvedOptions'), []],
  [intlProbe('DateTimeFormat', 'resolvedOptions'), []],
  [intlProbe('DisplayNames', 'resolvedOptions'), []],
  [intlProbe('ListFormat', 'resolvedOptions'), []],
  [intlProbe('Locale', 'baseName'), []],
  [intlProbe('NumberFormat', 'resolvedOptions'), []],
  [intlProbe('PluralRules', 'resolvedOptions'), []],
  [intlProbe('RelativeTimeFormat', 'resolvedOptions'), []],
  [intlProbe('Segmenter', 'resolvedOptions'), []],
];

const SYMBOL_WEB_BRAND_PROBES = [
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

function hasBuiltinBrand(value) {
  try {
    if (
      NODE_UTIL_TYPES.isNativeError(value) ||
      NODE_UTIL_TYPES.isPromise(value) ||
      NODE_UTIL_TYPES.isDate(value) ||
      NODE_UTIL_TYPES.isRegExp(value) ||
      NODE_UTIL_TYPES.isMap(value) ||
      NODE_UTIL_TYPES.isSet(value) ||
      NODE_UTIL_TYPES.isWeakMap(value) ||
      NODE_UTIL_TYPES.isWeakSet(value) ||
      NODE_UTIL_TYPES.isMapIterator(value) ||
      NODE_UTIL_TYPES.isSetIterator(value) ||
      NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
      NODE_UTIL_TYPES.isArrayBufferView(value) ||
      NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
      NODE_UTIL_TYPES.isArgumentsObject(value) ||
      NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
      NODE_UTIL_TYPES.isGeneratorObject(value) ||
      NODE_UTIL_TYPES.isExternal(value) ||
      (typeof NODE_UTIL_TYPES.isKeyObject === 'function' &&
        NODE_UTIL_TYPES.isKeyObject(value)) ||
      (typeof NODE_UTIL_TYPES.isCryptoKey === 'function' &&
        NODE_UTIL_TYPES.isCryptoKey(value))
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
  let hasOwnSymbols = false;
  try {
    hasOwnSymbols = Object.getOwnPropertySymbols(value).length > 0;
  } catch {
    return true;
  }
  if (hasOwnSymbols) {
    for (const sym of WEB_BRAND_SYMBOLS) {
      try {
        if (REFLECT_APPLY(HAS_OWN, value, [sym])) return true;
      } catch {
        return true;
      }
    }
    for (const [probe, args] of SYMBOL_WEB_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readOwnStrict(record, key, label) {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) return undefined;
    return record[key];
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} field ${key} could not be read.`
    );
  }
}

function hasLoneSurrogate(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function requireValidString(value, label) {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    hasLoneSurrogate(value)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a non-empty valid string.`
    );
  }
  return value;
}

function requireAbsolutePath(value, label) {
  const checked = requireValidString(value, label);
  if (!path.isAbsolute(checked) && !path.posix.isAbsolute(checked)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be an absolute path.`
    );
  }
  return checked;
}

function requireSafeInt(value, label, minValue) {
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !Number.isSafeInteger(value) ||
    value < minValue
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a safe integer >= ${minValue}.`
    );
  }
  return value;
}

function snapshotDenseArray(value, label, maxLen) {
  let len;
  try {
    if (!ARRAY_IS_ARRAY(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a dense array.`
      );
    }
    len = value.length;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a dense array.`
    );
  }
  if (
    typeof len !== 'number' ||
    Object.is(len, -0) ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > maxLen
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a dense array with length <= ${maxLen}.`
    );
  }
  if (len > 0) {
    try {
      if (
        !REFLECT_APPLY(HAS_OWN, value, [0]) ||
        !REFLECT_APPLY(HAS_OWN, value, [len - 1])
      ) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not be sparse.`
        );
      }
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a dense array.`
      );
    }
  }
  const items = [];
  for (let index = 0; index < len; index += 1) {
    let item;
    try {
      if (!Object.is(value.length, len)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} length mutated during snapshot.`
        );
      }
      if (!REFLECT_APPLY(HAS_OWN, value, [index])) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not be sparse.`
        );
      }
      item = value[index];
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} element ${index} could not be read.`
      );
    }
    items.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} length could not be verified.`
    );
  }
  if (!Object.is(endLen, len)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} length mutated during snapshot.`
    );
  }
  return items;
}

function snapshotDenseStringArray(value, label, maxLen = MAX_STRING_LIST) {
  const raw = snapshotDenseArray(value, label, maxLen);
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    out.push(requireValidString(raw[i], `${label}[${i}]`));
  }
  return out;
}

function normalizeCopilotKitConfig(rawConfig) {
  if (!isPlainRecord(rawConfig)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'CopilotKit Knolo config must be a plain object.'
    );
  }
  const agentId = requireValidString(
    readOwnStrict(rawConfig, 'agentId', 'config'),
    'config.agentId'
  );
  const auditDir = requireAbsolutePath(
    readOwnStrict(rawConfig, 'auditDir', 'config'),
    'config.auditDir'
  );
  const rawMounts = snapshotDenseArray(
    readOwnStrict(rawConfig, 'mounts', 'config'),
    'config.mounts',
    MAX_MOUNTS
  );
  if (rawMounts.length === 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'config.mounts must contain at least one pinned mount.'
    );
  }

  const seenIds = new Set();
  const mounts = rawMounts.map((rawMount, index) => {
    const label = `config.mounts[${index}]`;
    if (!isPlainRecord(rawMount)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a plain object.`
      );
    }
    const id = requireValidString(
      readOwnStrict(rawMount, 'id', label),
      `${label}.id`
    );
    if (seenIds.has(id)) {
      throw new KnoloPluginError('QUERY_INVALID', `Duplicate mount id: ${id}.`);
    }
    seenIds.add(id);
    const mountPath = requireAbsolutePath(
      readOwnStrict(rawMount, 'path', label),
      `${label}.path`
    );
    const sha256 = requireValidString(
      readOwnStrict(rawMount, 'sha256', label),
      `${label}.sha256`
    );
    if (!SHA256_HEX.test(sha256)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label}.sha256 must be a 64-character lowercase hex SHA-256 digest.`
      );
    }
    const stateRoot = requireValidString(
      readOwnStrict(rawMount, 'stateRoot', label),
      `${label}.stateRoot`
    );
    if (!STATE_ROOT_PATTERN.test(stateRoot)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label}.stateRoot must be a V5 sha256-<64-hex> root.`
      );
    }
    const policyPath = requireAbsolutePath(
      readOwnStrict(rawMount, 'policyPath', label),
      `${label}.policyPath`
    );
    const agents = snapshotDenseStringArray(
      readOwnStrict(rawMount, 'agents', label),
      `${label}.agents`
    );
    if (agents.length === 0) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label}.agents must contain at least one agent id.`
      );
    }
    const principal = requireValidString(
      readOwnStrict(rawMount, 'principal', label),
      `${label}.principal`
    );
    return {
      id,
      path: mountPath,
      sha256,
      stateRoot,
      policyPath,
      agents,
      principal,
    };
  });

  const normalized = {
    agentId,
    auditDir,
    mounts,
  };
  for (const [key, minVal] of [
    ['maxImageBytes', 1],
    ['maxHits', 1],
    ['maxExcerptBytes', 1],
    ['maxQueryBytes', 1],
    ['maxAuditRecords', 1],
    ['maxAuditBytes', 1],
  ]) {
    const optVal = readOwnStrict(rawConfig, key, 'config');
    if (optVal !== undefined) {
      normalized[key] = requireSafeInt(optVal, `config.${key}`, minVal);
    }
  }
  return normalized;
}

export async function loadKnoloCopilotKitConfigFile(configPath) {
  const checkedPath = requireAbsolutePath(configPath, 'configPath');
  let raw;
  try {
    raw = await readFile(checkedPath, 'utf8');
  } catch {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Knolo config could not be read: ${checkedPath}`
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `Knolo config is invalid JSON: ${checkedPath}`
    );
  }
  return normalizeCopilotKitConfig(parsed);
}

function validateSearchArgs(args) {
  if (!isPlainRecord(args)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'knolo_search arguments must be a plain object.'
    );
  }
  const query = requireValidString(
    readOwnStrict(args, 'query', 'knolo_search'),
    'knolo_search.query'
  );
  const rawImageIds = readOwnStrict(args, 'imageIds', 'knolo_search');
  const imageIds =
    rawImageIds === undefined
      ? undefined
      : snapshotDenseStringArray(rawImageIds, 'knolo_search.imageIds');
  const rawLimit = readOwnStrict(args, 'limit', 'knolo_search');
  const limit =
    rawLimit === undefined
      ? undefined
      : requireSafeInt(rawLimit, 'knolo_search.limit', 1);
  return {
    query,
    ...(imageIds !== undefined ? { imageIds } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
}

function validateGetArgs(args) {
  if (!isPlainRecord(args)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'knolo_get arguments must be a plain object.'
    );
  }
  const imageId = requireValidString(
    readOwnStrict(args, 'imageId', 'knolo_get'),
    'knolo_get.imageId'
  );
  const objectId = requireValidString(
    readOwnStrict(args, 'objectId', 'knolo_get'),
    'knolo_get.objectId'
  );
  const stateRoot = requireValidString(
    readOwnStrict(args, 'stateRoot', 'knolo_get'),
    'knolo_get.stateRoot'
  );
  const rawStart = readOwnStrict(args, 'start', 'knolo_get');
  const start =
    rawStart === undefined
      ? undefined
      : requireSafeInt(rawStart, 'knolo_get.start', 0);
  const rawEnd = readOwnStrict(args, 'end', 'knolo_get');
  const end =
    rawEnd === undefined
      ? undefined
      : requireSafeInt(rawEnd, 'knolo_get.end', 0);
  return {
    imageId,
    objectId,
    stateRoot,
    ...(start !== undefined ? { start } : {}),
    ...(end !== undefined ? { end } : {}),
  };
}

function validateVerifyArgs(args) {
  if (args === undefined) return { imageId: undefined, receiptId: undefined };
  if (!isPlainRecord(args)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'knolo_verify arguments must be a plain object.'
    );
  }
  const rawImageId = readOwnStrict(args, 'imageId', 'knolo_verify');
  const imageId =
    rawImageId === undefined
      ? undefined
      : requireValidString(rawImageId, 'knolo_verify.imageId');
  const rawReceiptId = readOwnStrict(args, 'receiptId', 'knolo_verify');
  let receiptId;
  if (rawReceiptId !== undefined) {
    receiptId = requireValidString(rawReceiptId, 'knolo_verify.receiptId');
    if (!QUERY_RECEIPT_ID.test(receiptId)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'knolo_verify.receiptId must be a qr_<24-hex> receipt id.'
      );
    }
  }
  return { imageId, receiptId };
}

export async function createKnoloCopilotKitTools(rawConfig) {
  const config = normalizeCopilotKitConfig(rawConfig);
  const caller = Object.freeze({ agentId: config.agentId });
  const service = await KnoloOpenClawService.create({
    mounts: config.mounts,
    auditDir: config.auditDir,
    ...(config.maxImageBytes !== undefined
      ? { maxImageBytes: config.maxImageBytes }
      : {}),
    ...(config.maxHits !== undefined ? { maxHits: config.maxHits } : {}),
    ...(config.maxExcerptBytes !== undefined
      ? { maxExcerptBytes: config.maxExcerptBytes }
      : {}),
    ...(config.maxQueryBytes !== undefined
      ? { maxQueryBytes: config.maxQueryBytes }
      : {}),
    ...(config.maxAuditRecords !== undefined
      ? { maxAuditRecords: config.maxAuditRecords }
      : {}),
    ...(config.maxAuditBytes !== undefined
      ? { maxAuditBytes: config.maxAuditBytes }
      : {}),
  });

  const searchTool = {
    name: 'knolo_search',
    description: KNOLO_SEARCH_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search terms or a quoted whole phrase.',
        },
        imageIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional subset of mounted image ids to search.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          description: 'Optional maximum number of hits per image.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async execute(args) {
      const request = validateSearchArgs(args);
      const result = await service.search(request, caller);
      const citations = result.hits.map((hit) => ({
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: hit.stateRoot,
        planRoot: hit.planRoot,
        resultRoot: hit.resultRoot,
        receiptId: hit.receiptId,
        match: hit.match,
        start: hit.start,
        end: hit.end,
        excerpt: hit.excerpt,
      }));
      return {
        version: result.version,
        hits: result.hits,
        receipts: result.receipts,
        citations,
      };
    },
  };

  const getTool = {
    name: 'knolo_get',
    description:
      'Read a bounded slice of an authorized object from a pinned Knolo Knowledge Image using the imageId, objectId, and stateRoot returned by knolo_search.',
    parameters: {
      type: 'object',
      properties: {
        imageId: { type: 'string' },
        objectId: { type: 'string' },
        stateRoot: { type: 'string' },
        start: { type: 'integer', minimum: 0 },
        end: { type: 'integer', minimum: 0 },
      },
      required: ['imageId', 'objectId', 'stateRoot'],
      additionalProperties: false,
    },
    async execute(args) {
      const request = validateGetArgs(args);
      return service.get(request, caller);
    },
  };

  const verifyTool = {
    name: 'knolo_verify',
    description:
      'Verify mounted Knolo Knowledge Image digests and state roots (and optionally a qr_ query receipt). A receipt is an integrity check; it does not mean a claim is proven.',
    parameters: {
      type: 'object',
      properties: {
        imageId: {
          type: 'string',
          description: 'Optional mounted image id to verify.',
        },
        receiptId: {
          type: 'string',
          description: 'Optional qr_<24-hex> query receipt id to replay.',
        },
      },
      additionalProperties: false,
    },
    async execute(args) {
      const { imageId, receiptId } = validateVerifyArgs(args);
      const verifications = await service.verify(imageId, caller);
      if (receiptId !== undefined) {
        await service.verifyReceipt(receiptId);
        return {
          verifications,
          receiptVerified: true,
          receiptId,
        };
      }
      return { verifications };
    },
  };

  const statusTool = {
    name: 'knolo_status',
    description:
      'List mounted pinned Knolo Knowledge Images and their verified state roots for the host agent.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async execute(args) {
      if (args !== undefined && !isPlainRecord(args)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'knolo_status arguments must be a plain object.'
        );
      }
      return {
        agentId: caller.agentId,
        mounts: service.status(caller),
      };
    },
  };

  const tools = [searchTool, getTool, verifyTool, statusTool];
  const actions = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    handler: tool.execute,
  }));
  const byName = Object.create(null);
  for (const tool of tools) {
    byName[tool.name] = tool;
  }

  return {
    agentId: caller.agentId,
    tools,
    actions,
    byName,
    service,
    async verifyReceipt(receiptId) {
      const checked = requireValidString(receiptId, 'receiptId');
      if (!QUERY_RECEIPT_ID.test(checked)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'receiptId must be a qr_<24-hex> receipt id.'
        );
      }
      await service.verifyReceipt(checked);
      return { verified: true, receiptId: checked };
    },
  };
}
