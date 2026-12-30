#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { types as NODE_UTIL_TYPES } from 'node:util';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const NON_EXOTIC_CACHE = new WeakSet();
const REGISTRY_TOKEN = {};

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const DOM_EXCEPTION_NAME_GET =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL_GET =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const EVENT_TYPE_GET =
  typeof Event === 'function'
    ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
    : undefined;
const READABLE_STREAM_LOCKED_GET =
  typeof ReadableStream === 'function'
    ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
    : undefined;
const WRITABLE_STREAM_LOCKED_GET =
  typeof WritableStream === 'function'
    ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
    : undefined;
const TRANSFORM_STREAM_READABLE_GET =
  typeof TransformStream === 'function'
    ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
        ?.get
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const ARRAY_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES = (() => {
  const probes = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  for (const name of [
    'DateTimeFormat',
    'NumberFormat',
    'Collator',
    'PluralRules',
    'RelativeTimeFormat',
    'ListFormat',
    'Segmenter',
    'DisplayNames',
  ]) {
    const fn = Intl[name]?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn);
  }
  if (typeof Intl.Locale === 'function') {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      Intl.Locale.prototype,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  for (const make of [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ]) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {}
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS = (() => {
  const getters = [];
  if (typeof Headers !== 'function') return Object.freeze(getters);
  try {
    const stripped = Object.setPrototypeOf(new Headers(), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        desc.get.call(stripped);
        okStripped = true;
      } catch {}
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        desc.get.call(plain);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        desc.get.call(nullObj);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) getters.push(desc.get);
    }
  } catch {}
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS = Object.freeze(
  [
    'isNativeError',
    'isDate',
    'isRegExp',
    'isMap',
    'isSet',
    'isWeakMap',
    'isWeakSet',
    'isPromise',
    'isAnyArrayBuffer',
    'isArrayBufferView',
    'isArgumentsObject',
    'isBoxedPrimitive',
    'isGeneratorObject',
    'isMapIterator',
    'isSetIterator',
    'isModuleNamespaceObject',
    'isExternal',
    'isCryptoKey',
    'isKeyObject',
  ]
    .map((name) => NODE_UTIL_TYPES?.[name])
    .filter((fn) => typeof fn === 'function')
);

const UNCONDITIONAL_CALL_PROBES = Object.freeze(
  [
    WEAK_REF_DEREF,
    URL_HREF_GET,
    URL_SEARCH_PARAMS_TO_STRING,
    DOM_EXCEPTION_NAME_GET,
    ABORT_CONTROLLER_SIGNAL_GET,
    ABORT_SIGNAL_ABORTED_GET,
    EVENT_TYPE_GET,
    READABLE_STREAM_LOCKED_GET,
    WRITABLE_STREAM_LOCKED_GET,
    TRANSFORM_STREAM_READABLE_GET,
    BLOB_SIZE_GET,
    TEXT_ENCODER_ENCODING_GET,
    TEXT_DECODER_ENCODING_GET,
    ARRAY_ITER_NEXT,
    STRING_ITER_NEXT,
    REGEXP_ITER_NEXT,
    GENERATOR_RETURN,
    ...INTL_BRAND_PROBES,
    ...HEADERS_BRAND_GETTERS,
  ].filter((fn) => typeof fn === 'function')
);

function withSuppressedStackTrace(fn) {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? desc.value : undefined;
  if (canAdjust) {
    Error.stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust) {
      Error.stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value) {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i](value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i])) return true;
    } catch {
      return true;
    }
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < UNCONDITIONAL_CALL_PROBES.length; i += 1) {
      try {
        UNCONDITIONAL_CALL_PROBES[i].call(value);
        return true;
      } catch {}
    }
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        FINAL_REG_UNREGISTER.call(value, REGISTRY_TOKEN);
        return true;
      } catch {}
    }
    return false;
  });
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  let canCache = false;
  try {
    canCache =
      typeof NODE_UTIL_TYPES?.isProxy === 'function' &&
      !NODE_UTIL_TYPES.isProxy(value);
  } catch {
    return false;
  }
  if (canCache && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (canCache) NON_EXOTIC_CACHE.add(value);
  return true;
}

function readOwnField(record, key) {
  if (!HAS_OWN.call(record, key)) return undefined;
  return record[key];
}

function snapshotDenseArray(value, label) {
  let isArr;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length is unreadable.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let hasIndex;
    try {
      hasIndex = HAS_OWN.call(value, i);
    } catch {
      throw new TypeError(`${label} could not be inspected at index ${i}.`);
    }
    if (!hasIndex) {
      throw new TypeError(`${label} must not be sparse at index ${i}.`);
    }
    out.push(value[i]);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} mutated during inspection.`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} mutated during inspection.`);
  }
  return out;
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return '[unserializable payload]';
  }
}

export function extractSearchPayload(search) {
  if (!isPlainObject(search)) {
    throw new Error('Invalid knolo_search response.');
  }
  if (readOwnField(search, 'isError')) {
    throw new Error(safeJson(search));
  }
  const structured = readOwnField(search, 'structuredContent');
  if (structured !== undefined && structured !== null) {
    if (!isPlainObject(structured)) {
      throw new Error('knolo_search structuredContent must be a plain object.');
    }
    return structured;
  }
  const rawContent = readOwnField(search, 'content');
  const content =
    rawContent === undefined || rawContent === null
      ? []
      : snapshotDenseArray(rawContent, 'knolo_search content');
  let text = '';
  for (let i = 0; i < content.length; i += 1) {
    const part = content[i];
    if (!isPlainObject(part)) continue;
    if (readOwnField(part, 'type') !== 'text') continue;
    const partText = readOwnField(part, 'text');
    if (typeof partText === 'string') {
      text = partText;
      break;
    }
  }
  if (!text.trim()) {
    throw new Error('Empty knolo_search response payload.');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `Invalid JSON in knolo_search response: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!isPlainObject(parsed)) {
    throw new Error('knolo_search response payload must be a JSON object.');
  }
  return parsed;
}

async function main() {
  const configPath =
    typeof process.env.KNOLO_MCP_CONFIG === 'string'
      ? process.env.KNOLO_MCP_CONFIG.trim()
      : '';
  if (!configPath || configPath.includes('\0')) {
    console.error(
      'Set KNOLO_MCP_CONFIG to an absolute knolo-mcp-shared.json path.'
    );
    process.exit(1);
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repo = path.resolve(here, '../..');
  const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
  if (!existsSync(mcpBin)) {
    console.error(
      'Missing MCP binary. Run npm run build --workspace @knolo/mcp first.'
    );
    process.exit(1);
  }

  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  let closedError = null;
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;

  function failAllPending(error) {
    if (!closedError) closedError = error;
    for (const [id, entry] of pending) {
      pending.delete(id);
      entry.reject(error);
    }
  }

  child.on('error', (error) => {
    failAllPending(new Error(`MCP server process error: ${error.message}`));
  });
  child.stdin.on('error', (error) => {
    failAllPending(new Error(`MCP server stdin error: ${error.message}`));
  });
  child.on('exit', (code, signal) => {
    const detail = signal ? `signal ${signal}` : `code ${code ?? 'unknown'}`;
    failAllPending(
      new Error(`MCP server exited before responding (${detail}).`)
    );
  });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (!isPlainObject(message)) return;
    const messageId = readOwnField(message, 'id');
    if (messageId !== undefined && pending.has(messageId)) {
      const entry = pending.get(messageId);
      pending.delete(messageId);
      const messageError = readOwnField(message, 'error');
      if (messageError) entry.reject(new Error(safeJson(messageError)));
      else entry.resolve(readOwnField(message, 'result'));
    }
  });

  function request(method, params = {}) {
    if (closedError) return Promise.reject(closedError);
    if (child.stdin.destroyed) {
      return Promise.reject(new Error('MCP server stdin closed.'));
    }
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}`));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'windows-node-ci-pack', version: '1.0.0' },
    });
    if (!child.stdin.destroyed) {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
      );
    }

    const query = process.argv.slice(2).join(' ') || 'PATHEXT shim';
    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 3 },
    });

    const payload = extractSearchPayload(search);
    const rawHits = readOwnField(payload, 'hits');
    const hits = Array.isArray(rawHits) ? rawHits : [];
    const rawReceipts = readOwnField(payload, 'receipts');
    const receipts = Array.isArray(rawReceipts) ? rawReceipts : [];
    const firstReceipt =
      receipts.length > 0 && isPlainObject(receipts[0])
        ? readOwnField(receipts[0], 'receiptId')
        : undefined;
    const firstHitReceipt =
      hits.length > 0 && isPlainObject(hits[0])
        ? readOwnField(hits[0], 'receiptId')
        : undefined;
    const receiptIdCandidate = firstReceipt ?? firstHitReceipt ?? '';
    const receiptId =
      typeof receiptIdCandidate === 'string' ? receiptIdCandidate : '';

    console.log(
      JSON.stringify(
        {
          query,
          hitCount: readOwnField(payload, 'hitCount'),
          paths: hits.map((hit) =>
            isPlainObject(hit)
              ? readOwnField(hit, 'source') ||
                readOwnField(hit, 'path') ||
                readOwnField(hit, 'objectId')
              : undefined
          ),
          receiptId,
        },
        null,
        2
      )
    );
    if (!receiptId.startsWith('qr_')) {
      throw new Error(`Missing qr_ receipt id in ${safeJson(payload)}`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (stderr) console.error(stderr.trim());
    process.exitCode = 1;
  } finally {
    failAllPending(new Error('MCP client closed.'));
    rl.close();
    if (!child.stdin.destroyed) {
      child.stdin.end();
    }
    if (child.exitCode === null && !child.killed) {
      child.kill();
    }
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
