import type { CegLimits } from './constants.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';

export type YamlParse =
  { ok: true; value: unknown } | { ok: false; diagnostics: CegDiagnostic[] };

type Line = { indent: number; text: string; number: number };

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const NON_EXOTIC_CACHE = new WeakSet<object>();
const REGISTRY_TOKEN: object = {};
const NOOP = (): void => {};

const NODE_UTIL_TYPES:
  Record<string, ((value: unknown) => boolean) | undefined> | undefined =
  (() => {
    try {
      const proc = (
        globalThis as {
          process?: { getBuiltinModule?: (id: string) => unknown };
        }
      ).process;
      if (typeof proc?.getBuiltinModule === 'function') {
        const mod = proc.getBuiltinModule('node:util') as
          | {
              types?: Record<string, ((value: unknown) => boolean) | undefined>;
            }
          | undefined;
        return mod?.types;
      }
    } catch {
      /* non-Node or Node < 20.16 without getBuiltinModule */
    }
    return undefined;
  })();

const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO?.copyWithin as
  ((target: number, start: number, end?: number) => unknown) | undefined;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const BOOL_VALUE_OF = Boolean.prototype.valueOf;
const NUM_VALUE_OF = Number.prototype.valueOf;
const STR_VALUE_OF = String.prototype.valueOf;
const SYM_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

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
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const MAP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES: ReadonlyArray<() => unknown> = (() => {
  const probes: Array<() => unknown> = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  const intlObj = Intl as unknown as Record<
    string,
    { prototype?: Record<string, unknown> } | undefined
  >;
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
    const fn = intlObj[name]?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn as () => unknown);
  }
  const localeProto = intlObj.Locale?.prototype;
  if (localeProto) {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      localeProto,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS: ReadonlyArray<symbol> = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ];
  for (const make of makers) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {
      /* unavailable in runtime */
    }
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS: ReadonlyArray<() => unknown> = (() => {
  const getters: Array<() => unknown> = [];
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
      } catch {
        /* ignore */
      }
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
  } catch {
    /* ignore */
  }
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS: ReadonlyArray<(value: unknown) => boolean> =
  Object.freeze(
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
      .filter(
        (fn): fn is (value: unknown) => boolean => typeof fn === 'function'
      )
  );

const FALLBACK_CALL_PROBES: ReadonlyArray<(...args: unknown[]) => unknown> =
  Object.freeze(
    [
      DATE_VALUE_OF,
      REGEXP_SOURCE_GET,
      MAP_SIZE_GET,
      SET_SIZE_GET,
      ARRAY_BUFFER_BYTE_LENGTH_GET,
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET,
      DATA_VIEW_BYTE_LENGTH_GET,
      BOOL_VALUE_OF,
      NUM_VALUE_OF,
      STR_VALUE_OF,
      SYM_VALUE_OF,
      BIGINT_VALUE_OF,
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
      MAP_ITER_NEXT,
      SET_ITER_NEXT,
      GENERATOR_RETURN,
      ...INTL_BRAND_PROBES,
      ...HEADERS_BRAND_GETTERS,
    ].filter(
      (fn): fn is (...args: unknown[]) => unknown => typeof fn === 'function'
    )
  );

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? (desc.value as number) : undefined;
  if (canAdjust) {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust && previous !== undefined) {
      (Error as { stackTraceLimit: number }).stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value: object): boolean {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i]!(value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i]!)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (
      value instanceof Array ||
      value instanceof Error ||
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof Promise ||
      ArrayBuffer.isView(value)
    ) {
      return true;
    }
    if (
      TYPED_ARRAY_TAG_GET !== undefined &&
      REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) !== undefined
    ) {
      return true;
    }
  } catch {
    return true;
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < FALLBACK_CALL_PROBES.length; i += 1) {
      try {
        REFLECT_APPLY(FALLBACK_CALL_PROBES[i]!, value, []);
        return true;
      } catch {
        /* not this brand */
      }
    }
    try {
      REFLECT_APPLY(WEAK_MAP_HAS, value, [REGISTRY_TOKEN]);
      return true;
    } catch {
      /* not WeakMap */
    }
    try {
      REFLECT_APPLY(WEAK_SET_HAS, value, [REGISTRY_TOKEN]);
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
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        REFLECT_APPLY(FINAL_REG_UNREGISTER, value, [REGISTRY_TOKEN]);
        return true;
      } catch {
        /* not FinalizationRegistry */
      }
    }
    return false;
  });
}

function canCacheNonExotic(value: object): boolean {
  if (NODE_UTIL_TYPES === undefined) return false;
  const isProxy = NODE_UTIL_TYPES.isProxy;
  if (typeof isProxy !== 'function') return false;
  try {
    return !isProxy(value);
  } catch {
    return false;
  }
}

function isPlainLimitsObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  const cacheable = canCacheNonExotic(value);
  if (cacheable && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (cacheable) NON_EXOTIC_CACHE.add(value);
  return true;
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  if (!REFLECT_APPLY(HAS_OWN, record, [key])) return undefined;
  return record[key];
}

function defineYamlProp(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.enumerable = true;
  desc.writable = true;
  desc.configurable = true;
  Object.defineProperty(target, key, desc);
}

function hasLoneSurrogateYaml(value: string): boolean {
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

/**
 * Block-YAML subset for CEG Source.
 * Flow collections, anchors, and tabs are rejected.
 * JSON remains available for the same object model.
 */
export function parseYamlSubset(text: string, limits: CegLimits): YamlParse {
  if (typeof text !== 'string') {
    return fail('CEG_PARSE', '', 'CEG source must be a string.');
  }
  const safeLimits = snapshotLimits(limits);
  if (!safeLimits) {
    return fail('CEG_LIMIT_EXCEEDED', '', 'Invalid CEG YAML limits.');
  }
  if (text.length > safeLimits.maxSourceBytes) {
    return fail(
      'CEG_LIMIT_EXCEEDED',
      '',
      `Source exceeds ${safeLimits.maxSourceBytes} bytes.`
    );
  }
  if (text.includes('\0'))
    return fail('CEG_PARSE', '', 'Source contains a NUL byte.');
  const raw = text.split(/\r\n|\n|\r/);
  if (raw.length > safeLimits.maxLines) {
    return fail(
      'CEG_LIMIT_EXCEEDED',
      '',
      `Source exceeds ${safeLimits.maxLines} lines.`
    );
  }
  const lines: Line[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const line = raw[index] ?? '';
    if (line.includes('\t')) {
      return fail(
        'CEG_YAML_TAB',
        String(index + 1),
        'Tabs are not allowed in CEG YAML. Use spaces.'
      );
    }
    const stripped = stripComment(line);
    if (stripped.trim().length === 0) continue;
    const indent = leadingSpaces(stripped);
    lines.push({
      indent,
      text: stripped.slice(indent).trimEnd(),
      number: index + 1,
    });
  }
  if (lines.length === 0) return fail('CEG_PARSE', '', 'CEG source is empty.');
  try {
    const parsed = parseNode(lines, 0, safeLimits, 0);
    if (parsed.index !== lines.length) {
      const extra = lines[parsed.index];
      return fail(
        'CEG_PARSE',
        String(extra?.number ?? ''),
        'Unexpected trailing YAML content.'
      );
    }
    return { ok: true, value: parsed.value };
  } catch (error) {
    if (error instanceof YamlError)
      return { ok: false, diagnostics: [error.diagnostic] };
    throw error;
  }
}

function snapshotLimits(
  limits: CegLimits
): Pick<CegLimits, 'maxSourceBytes' | 'maxLines' | 'maxDepth'> | null {
  if (!isPlainLimitsObject(limits)) return null;
  try {
    const maxSourceBytes = readOwnField(limits, 'maxSourceBytes');
    const maxLines = readOwnField(limits, 'maxLines');
    const maxDepth = readOwnField(limits, 'maxDepth');
    if (
      !isPositiveSafeInt(maxSourceBytes) ||
      !isPositiveSafeInt(maxLines) ||
      !isNonNegativeSafeInt(maxDepth)
    ) {
      return null;
    }
    return { maxSourceBytes, maxLines, maxDepth };
  } catch {
    return null;
  }
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

class YamlError extends Error {
  readonly diagnostic: CegDiagnostic;

  constructor(code: string, path: string, message: string) {
    super(message);
    this.diagnostic = diagnostic('error', code, path, message);
  }
}

type ParsedLimits = Pick<CegLimits, 'maxSourceBytes' | 'maxLines' | 'maxDepth'>;

function parseNode(
  lines: Line[],
  index: number,
  limits: ParsedLimits,
  depth: number
): { value: unknown; index: number } {
  if (depth > limits.maxDepth) {
    throw new YamlError(
      'CEG_LIMIT_EXCEEDED',
      String(lines[index]?.number ?? ''),
      'YAML nesting is too deep.'
    );
  }
  const line = lines[index];
  if (!line) throw new YamlError('CEG_PARSE', '', 'Expected a YAML value.');
  if (line.text === '-' || line.text.startsWith('- '))
    return parseSequence(lines, index, limits, depth);
  return parseMap(lines, index, limits, depth);
}

function parseMap(
  lines: Line[],
  index: number,
  limits: ParsedLimits,
  depth: number
): { value: Record<string, unknown>; index: number } {
  const indent = lines[index]?.indent ?? 0;
  const map: Record<string, unknown> = {};
  let cursor = index;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (!line || line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlError(
        'CEG_PARSE',
        String(line.number),
        'YAML indentation does not match an open map.'
      );
    }
    if (line.text.startsWith('- ') || line.text === '-') break;
    const split = splitKey(line.text, line.number);
    if (HAS_OWN.call(map, split.key)) {
      throw new YamlError(
        'CEG_DUPLICATE_KEY',
        `${line.number}`,
        `Duplicate YAML key "${split.key}".`
      );
    }
    if (split.rest === undefined) {
      const next = lines[cursor + 1];
      if (!next || next.indent <= indent) {
        defineYamlProp(map, split.key, null);
        cursor += 1;
        continue;
      }
      const nested = parseNode(lines, cursor + 1, limits, depth + 1);
      defineYamlProp(map, split.key, nested.value);
      cursor = nested.index;
      continue;
    }
    defineYamlProp(map, split.key, parseScalar(split.rest, line.number));
    cursor += 1;
  }
  return { value: map, index: cursor };
}

function parseSequence(
  lines: Line[],
  index: number,
  limits: ParsedLimits,
  depth: number
): { value: unknown[]; index: number } {
  const indent = lines[index]?.indent ?? 0;
  const items: unknown[] = [];
  let cursor = index;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (!line || line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlError(
        'CEG_PARSE',
        String(line.number),
        'YAML indentation does not match an open list.'
      );
    }
    if (!(line.text === '-' || line.text.startsWith('- '))) break;
    const rest = line.text === '-' ? '' : line.text.slice(2).trim();
    if (rest.length === 0) {
      const next = lines[cursor + 1];
      if (!next || next.indent <= indent) {
        items.push(null);
        cursor += 1;
        continue;
      }
      const nested = parseNode(lines, cursor + 1, limits, depth + 1);
      items.push(nested.value);
      cursor = nested.index;
      continue;
    }
    if (isKeyLine(rest)) {
      const inline = splitKey(rest, line.number);
      const item: Record<string, unknown> = {};
      const itemIndent = indent + 2;
      if (inline.rest === undefined) {
        const next = lines[cursor + 1];
        if (
          next &&
          (next.indent > itemIndent ||
            (next.indent === itemIndent &&
              (next.text === '-' || next.text.startsWith('- '))))
        ) {
          const nested = parseNode(lines, cursor + 1, limits, depth + 1);
          defineYamlProp(item, inline.key, nested.value);
          cursor = nested.index;
        } else {
          defineYamlProp(item, inline.key, null);
          cursor += 1;
        }
      } else {
        defineYamlProp(item, inline.key, parseScalar(inline.rest, line.number));
        cursor += 1;
      }
      while (cursor < lines.length) {
        const follow = lines[cursor];
        if (!follow || follow.indent < itemIndent) break;
        if (follow.text.startsWith('- ') || follow.text === '-') break;
        if (follow.indent > itemIndent) {
          throw new YamlError(
            'CEG_PARSE',
            String(follow.number),
            'YAML indentation does not match a list item.'
          );
        }
        const field = splitKey(follow.text, follow.number);
        if (HAS_OWN.call(item, field.key)) {
          throw new YamlError(
            'CEG_DUPLICATE_KEY',
            String(follow.number),
            `Duplicate YAML key "${field.key}".`
          );
        }
        if (field.rest === undefined) {
          const next = lines[cursor + 1];
          if (!next || next.indent <= follow.indent) {
            defineYamlProp(item, field.key, null);
            cursor += 1;
            continue;
          }
          const nested = parseNode(lines, cursor + 1, limits, depth + 1);
          defineYamlProp(item, field.key, nested.value);
          cursor = nested.index;
          continue;
        }
        defineYamlProp(item, field.key, parseScalar(field.rest, follow.number));
        cursor += 1;
      }
      items.push(item);
      continue;
    }
    items.push(parseScalar(rest, line.number));
    cursor += 1;
  }
  return { value: items, index: cursor };
}

function splitKey(
  text: string,
  line: number
): { key: string; rest: string | undefined } {
  if (text.startsWith('-') || text.startsWith('{') || text.startsWith('[')) {
    throw new YamlError(
      'CEG_YAML_UNSUPPORTED',
      String(line),
      'Flow YAML and nested dashes in keys are not accepted.'
    );
  }
  if (text.startsWith('&') || text.startsWith('*') || text.startsWith('!')) {
    throw new YamlError(
      'CEG_YAML_UNSUPPORTED',
      String(line),
      'YAML anchors, aliases, and tags are not accepted.'
    );
  }
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ':') {
      const key = text.slice(0, index).trim();
      const after = text.slice(index + 1);
      if (key.length === 0)
        throw new YamlError('CEG_PARSE', String(line), 'YAML key is empty.');
      if (after.length === 0)
        return { key: guardKey(unquoteKey(key, line), line), rest: undefined };
      if (!after.startsWith(' '))
        throw new YamlError(
          'CEG_PARSE',
          String(line),
          'YAML keys require ": " before a value.'
        );
      return {
        key: guardKey(unquoteKey(key, line), line),
        rest: after.trim(),
      };
    }
  }
  throw new YamlError('CEG_PARSE', String(line), 'Expected a YAML key.');
}

function guardKey(key: string, line: number): string {
  if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
    throw new YamlError(
      'CEG_PARSE',
      String(line),
      `YAML key "${key}" is not allowed.`
    );
  }
  if (key.includes('\u0000') || hasLoneSurrogateYaml(key)) {
    throw new YamlError(
      'CEG_PARSE',
      String(line),
      'YAML key must not contain NUL bytes or lone UTF-16 surrogates.'
    );
  }
  return key;
}

function unquoteKey(key: string, line: number): string {
  if (key.startsWith('"') || key.startsWith("'")) {
    const value = parseScalar(key, line);
    if (typeof value !== 'string' || value.length === 0) {
      throw new YamlError('CEG_PARSE', String(line), 'YAML key is empty.');
    }
    return value;
  }
  if (key.includes('#'))
    throw new YamlError(
      'CEG_PARSE',
      String(line),
      'Unquoted YAML key contains "#".'
    );
  return key;
}

function isKeyLine(text: string): boolean {
  if (text.startsWith('"') || text.startsWith("'")) return false;
  const colon = text.indexOf(':');
  return colon > 0 && (text.length === colon + 1 || text[colon + 1] === ' ');
}

function parseScalar(text: string, line: number): unknown {
  if (text.startsWith('{') || text.startsWith('[')) {
    throw new YamlError(
      'CEG_YAML_UNSUPPORTED',
      String(line),
      'Flow YAML collections are not accepted. Use block YAML or JSON.'
    );
  }
  if (text.startsWith('|') || text.startsWith('>')) {
    throw new YamlError(
      'CEG_YAML_UNSUPPORTED',
      String(line),
      'Multiline YAML scalars are not accepted.'
    );
  }
  if (text.startsWith('&') || text.startsWith('*') || text.startsWith('!')) {
    throw new YamlError(
      'CEG_YAML_UNSUPPORTED',
      String(line),
      'YAML anchors, aliases, and tags are not accepted.'
    );
  }
  if (text.startsWith('"')) {
    const parsed = parseDouble(text, line);
    if (parsed.includes('\u0000') || hasLoneSurrogateYaml(parsed)) {
      throw new YamlError(
        'CEG_PARSE',
        String(line),
        'YAML string must not contain NUL bytes or lone UTF-16 surrogates.'
      );
    }
    return parsed;
  }
  if (text.startsWith("'")) {
    const parsed = parseSingle(text, line);
    if (parsed.includes('\u0000') || hasLoneSurrogateYaml(parsed)) {
      throw new YamlError(
        'CEG_PARSE',
        String(line),
        'YAML string must not contain NUL bytes or lone UTF-16 surrogates.'
      );
    }
    return parsed;
  }
  if (text === 'null' || text === '~' || text === 'Null' || text === 'NULL')
    return null;
  if (text === 'true' || text === 'True' || text === 'TRUE') return true;
  if (text === 'false' || text === 'False' || text === 'FALSE') return false;
  if (/^-?(0|[1-9][0-9]*)$/.test(text)) {
    const value = Number(text);
    if (!Number.isSafeInteger(value)) {
      throw new YamlError(
        'CEG_LIMIT_EXCEEDED',
        String(line),
        'Integer is outside the safe integer range.'
      );
    }
    return value;
  }
  if (text.includes('\u0000') || hasLoneSurrogateYaml(text)) {
    throw new YamlError(
      'CEG_PARSE',
      String(line),
      'YAML scalar must not contain NUL bytes or lone UTF-16 surrogates.'
    );
  }
  return text;
}

function parseDouble(text: string, line: number): string {
  if (!text.startsWith('"') || text.length < 2) {
    throw new YamlError('CEG_PARSE', String(line), 'Unclosed double quote.');
  }
  let out = '';
  for (let index = 1; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === '"') {
      if (index !== text.length - 1) {
        throw new YamlError(
          'CEG_PARSE',
          String(line),
          'Unexpected characters after closing double quote.'
        );
      }
      return out;
    }
    if (ch === '\\') {
      const next = text[index + 1];
      if (next === undefined) {
        throw new YamlError(
          'CEG_PARSE',
          String(line),
          'Unclosed escape sequence.'
        );
      }
      if (next === '"' || next === '\\' || next === '/') out += next;
      else if (next === 'n') out += '\n';
      else if (next === 't') out += '\t';
      else
        throw new YamlError(
          'CEG_PARSE',
          String(line),
          'Unsupported string escape.'
        );
      index += 1;
      continue;
    }
    out += ch ?? '';
  }
  throw new YamlError('CEG_PARSE', String(line), 'Unclosed double quote.');
}

function parseSingle(text: string, line: number): string {
  if (!text.startsWith("'") || text.length < 2) {
    throw new YamlError('CEG_PARSE', String(line), 'Unclosed single quote.');
  }
  let out = '';
  for (let index = 1; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === "'") {
      if (text[index + 1] === "'") {
        out += "'";
        index += 1;
        continue;
      }
      if (index !== text.length - 1) {
        throw new YamlError(
          'CEG_PARSE',
          String(line),
          'Unescaped single quote.'
        );
      }
      return out;
    }
    out += ch ?? '';
  }
  throw new YamlError('CEG_PARSE', String(line), 'Unclosed single quote.');
}

function stripComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#') return line.slice(0, index);
  }
  return line;
}

function leadingSpaces(line: string): number {
  let count = 0;
  while (line[count] === ' ') count += 1;
  return count;
}

function fail(code: string, path: string, message: string): YamlParse {
  return { ok: false, diagnostics: [diagnostic('error', code, path, message)] };
}
