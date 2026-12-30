import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROBE_OBJ: object = {};
const NOOP = (): void => {};

type UtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

const HOST_UTIL_TYPES: UtilTypes | undefined = (() => {
  try {
    const host = globalThis as {
      process?: { getBuiltinModule?: (id: string) => unknown };
    };
    const mod = host.process?.getBuiltinModule?.('node:util/types') as
      UtilTypes | undefined;
    return mod && typeof mod.isDate === 'function' ? mod : undefined;
  } catch {
    return undefined;
  }
})();

const OWN_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const sample = (factory: () => unknown): void => {
    try {
      const obj = factory();
      if (obj && typeof obj === 'object') {
        for (const sym of Object.getOwnPropertySymbols(obj)) syms.add(sym);
      }
    } catch {
      // host runtime omits this global
    }
  };
  sample(() => (typeof EventTarget === 'function' ? new EventTarget() : null));
  sample(() => (typeof Headers === 'function' ? new Headers() : null));
  sample(() => (typeof FormData === 'function' ? new FormData() : null));
  sample(() => (typeof Response === 'function' ? new Response() : null));
  sample(() =>
    typeof Request === 'function' ? new Request('https://example.com') : null
  );
  return [...syms];
})();

type BrandProbe = [Function | undefined, unknown[]];

function protoGetter(ctor: unknown, prop: string): Function | undefined {
  try {
    if (typeof ctor !== 'function') return undefined;
    return Object.getOwnPropertyDescriptor(
      (ctor as { prototype?: object }).prototype,
      prop
    )?.get;
  } catch {
    return undefined;
  }
}

function intlProbe(
  name: string,
  prop: string = 'resolvedOptions'
): Function | undefined {
  try {
    const intl = (globalThis as { Intl?: Record<string, unknown> }).Intl;
    const ctor = intl?.[name] as
      { prototype?: Record<string, unknown> } | undefined;
    if (!ctor?.prototype) return undefined;
    if (prop === 'resolvedOptions') {
      return typeof ctor.prototype.resolvedOptions === 'function'
        ? (ctor.prototype.resolvedOptions as Function)
        : undefined;
    }
    return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
  } catch {
    return undefined;
  }
}

const HEADERS_SYMBOL_PROBES: BrandProbe[] = (() => {
  const out: BrandProbe[] = [];
  try {
    if (typeof Headers !== 'function') return out;
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const getter = Object.getOwnPropertyDescriptor(
        Headers.prototype,
        sym
      )?.get;
      if (typeof getter !== 'function') continue;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        out.push([getter, []]);
      }
    }
  } catch {
    // ignore
  }
  return out;
})();

const FALLBACK_JS_PROBES: BrandProbe[] = [
  [Date.prototype.valueOf, []],
  [protoGetter(RegExp, 'source'), []],
  [protoGetter(Map, 'size'), []],
  [protoGetter(Set, 'size'), []],
  [WeakMap.prototype.has, [PROBE_OBJ]],
  [WeakSet.prototype.has, [PROBE_OBJ]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [protoGetter(ArrayBuffer, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? protoGetter(SharedArrayBuffer, 'byteLength')
      : undefined,
    [],
  ],
  [protoGetter(DataView, 'byteLength'), []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF((function* () {})()).return, []],
];

const EXTRA_HOST_PROBES: BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [PROBE_OBJ],
  ],
  [
    typeof DOMException === 'function'
      ? protoGetter(DOMException, 'name')
      : undefined,
    [],
  ],
  [typeof URL === 'function' ? protoGetter(URL, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? protoGetter(AbortSignal, 'aborted')
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? protoGetter(AbortController, 'signal')
      : undefined,
    [],
  ],
  [typeof Blob === 'function' ? protoGetter(Blob, 'size') : undefined, []],
  [
    typeof TextEncoder === 'function'
      ? protoGetter(TextEncoder, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? protoGetter(TextDecoder, 'encoding')
      : undefined,
    [],
  ],
  [typeof Event === 'function' ? protoGetter(Event, 'type') : undefined, []],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['__knolo_probe__', NOOP],
  ],
  [typeof Headers === 'function' ? Headers.prototype.has : undefined, ['x']],
  ...HEADERS_SYMBOL_PROBES,
  [typeof FormData === 'function' ? FormData.prototype.has : undefined, ['x']],
  [
    typeof Response === 'function'
      ? protoGetter(Response, 'status')
      : undefined,
    [],
  ],
  [typeof Request === 'function' ? protoGetter(Request, 'url') : undefined, []],
  [
    typeof ReadableStream === 'function'
      ? protoGetter(ReadableStream, 'locked')
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? protoGetter(WritableStream, 'locked')
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? protoGetter(TransformStream, 'readable')
      : undefined,
    [],
  ],
  [OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next, []],
  [intlProbe('DateTimeFormat'), []],
  [intlProbe('NumberFormat'), []],
  [intlProbe('Collator'), []],
  [intlProbe('PluralRules'), []],
  [intlProbe('RelativeTimeFormat'), []],
  [intlProbe('ListFormat'), []],
  [intlProbe('DisplayNames'), []],
  [intlProbe('Segmenter'), []],
  [intlProbe('Locale', 'baseName'), []],
];

const CLEARED_EXTRA_BRANDS = new WeakSet<object>();

function runProbes(value: object, probes: BrandProbe[]): boolean {
  for (let i = 0; i < probes.length; i += 1) {
    const [method, args] = probes[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function runProbesWithoutStack(value: object, probes: BrandProbe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!limit?.writable) return runProbes(value, probes);
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return runProbes(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (value === RegExp.prototype) return true;
    if (value instanceof Error) return true;
    if (HAS_OWN(value, Symbol.toStringTag)) return true;
    for (let i = 0; i < OWN_BRAND_SYMBOLS.length; i += 1) {
      if (HAS_OWN(value, OWN_BRAND_SYMBOLS[i])) return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (HOST_UTIL_TYPES) {
    try {
      if (HOST_UTIL_TYPES.isPromise?.(value)) {
        try {
          REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
        } catch {
          // ignore
        }
        return true;
      }
      if (
        HOST_UTIL_TYPES.isNativeError?.(value) ||
        HOST_UTIL_TYPES.isDate?.(value) ||
        HOST_UTIL_TYPES.isRegExp?.(value) ||
        HOST_UTIL_TYPES.isMap?.(value) ||
        HOST_UTIL_TYPES.isSet?.(value) ||
        HOST_UTIL_TYPES.isWeakMap?.(value) ||
        HOST_UTIL_TYPES.isWeakSet?.(value) ||
        HOST_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        HOST_UTIL_TYPES.isArrayBufferView?.(value) ||
        HOST_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        HOST_UTIL_TYPES.isArgumentsObject?.(value) ||
        HOST_UTIL_TYPES.isGeneratorObject?.(value) ||
        HOST_UTIL_TYPES.isMapIterator?.(value) ||
        HOST_UTIL_TYPES.isSetIterator?.(value) ||
        HOST_UTIL_TYPES.isExternal?.(value) ||
        HOST_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        HOST_UTIL_TYPES.isKeyObject?.(value) ||
        HOST_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
    const cacheable = HOST_UTIL_TYPES.isProxy?.(value) === false;
    if (cacheable && WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value)) {
      return false;
    }
    if (runProbesWithoutStack(value, EXTRA_HOST_PROBES)) return true;
    if (cacheable) WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
    return false;
  }
  return (
    runProbesWithoutStack(value, FALLBACK_JS_PROBES) ||
    runProbesWithoutStack(value, EXTRA_HOST_PROBES)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (hasExoticBrand(value)) return false;
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  try {
    return HAS_OWN(record, key) ? record[key] : undefined;
  } catch {
    throw new TypeError(`citationHeader ${key} could not be read.`);
  }
}

export function sliceText(text: string, markdown: boolean): TextSlice[] {
  if (typeof text !== 'string') {
    throw new TypeError('sliceText text must be a string.');
  }
  if (typeof markdown !== 'boolean') {
    throw new TypeError('sliceText markdown flag must be a boolean.');
  }
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    for (const [index, line] of lines.entries()) {
      const match = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
      if (match?.[1]) {
        const marker = match[1];
        const tail = line.slice(match[0].length);
        if (fence) {
          if (marker.startsWith(fence) && /^[ \t]*$/u.test(tail)) {
            fence = undefined;
          }
        } else if (marker[0] === '~' || !tail.includes('`')) {
          fence = marker;
        }
        continue;
      }
      if (!fence && index > 0 && /^#{1,6}\s+\S/u.test(line)) breaks.push(index);
    }
  }
  const slices: TextSlice[] = [];
  for (let index = 0; index < breaks.length; index += 1) {
    const start = breaks[index] ?? 0;
    const end = breaks[index + 1] ?? lines.length;
    for (let window = start; window < end; window += WINDOW_LINES) {
      const windowEnd = Math.min(window + WINDOW_LINES, end);
      const body = lines.slice(window, windowEnd).join('\n').trim();
      if (!body) continue;
      slices.push({
        startLine: window + 1,
        endLine: windowEnd,
        text: body,
      });
    }
  }
  return slices;
}

export function citationHeader(input: {
  source: string;
  locator: string;
  when?: string;
  agent?: string;
  body: string;
}): string {
  if (!isPlainRecord(input)) {
    throw new TypeError('citationHeader input must be a plain object.');
  }
  const source = ownField(input, 'source');
  const locator = ownField(input, 'locator');
  const when = ownField(input, 'when');
  const agent = ownField(input, 'agent');
  const body = ownField(input, 'body');
  if (
    typeof source !== 'string' ||
    typeof locator !== 'string' ||
    typeof body !== 'string'
  ) {
    throw new TypeError(
      'citationHeader source, locator, and body must be strings.'
    );
  }
  if (when !== undefined && typeof when !== 'string') {
    throw new TypeError('citationHeader when must be a string when present.');
  }
  if (agent !== undefined && typeof agent !== 'string') {
    throw new TypeError('citationHeader agent must be a string when present.');
  }
  const lines = [`source: ${source}`, `locator: ${locator}`];
  if (when) lines.push(`when: ${when}`);
  if (agent) lines.push(`agent: ${agent}`);
  return `${lines.join('\n')}\n\n${body}`;
}
