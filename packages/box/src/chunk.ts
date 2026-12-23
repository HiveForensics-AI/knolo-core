import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_VALUE_OF = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const PROBE_OBJ = {};
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return true;
  if (value instanceof Error) return true;
  if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return true;
  if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
    return true;
  }
  try {
    Reflect.apply(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    Reflect.apply(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    Reflect.apply(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    Reflect.apply(WEAK_MAP_HAS, value, [PROBE_OBJ]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    Reflect.apply(WEAK_SET_HAS, value, [PROBE_OBJ]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      Reflect.apply(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      Reflect.apply(DATA_VIEW_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (Reflect.apply(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      Reflect.apply(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_REGISTRY_UNREGISTER, value, [PROBE_OBJ]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of BOXED_VALUE_OF) {
    try {
      Reflect.apply(fn, value, []);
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
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Reflect.apply(HAS_OWN, record, [key]) ? record[key] : undefined;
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
