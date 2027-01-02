import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import { compareBytes, decodeString, encodeString } from './table_utils.js';

export const DEFAULT_VQF_LEXICON_PAGE_SIZE = 128;
export const MAX_VQF_LEXICON_PAGE_SIZE = 4096;

export type VqfLexiconPageDirectoryEntry = {
  firstTerm: string;
  firstTermBytes: Uint8Array;
  offset: number;
  length: number;
};

export type VqfEncodedLexiconPages = {
  pageSize: number;
  termCount: number;
  directory: VqfLexiconPageDirectoryEntry[];
  pages: Uint8Array;
};

const REFLECT_APPLY = Reflect.apply;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const ABORT_SIGNAL_ABORTED =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const BLOB_SIZE =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const MAP_ITERATOR_NEXT = Object.getPrototypeOf(new Map().entries())?.next;
const SET_ITERATOR_NEXT = Object.getPrototypeOf(new Set().values())?.next;
const GENERATOR_RETURN = Object.getPrototypeOf((function* () {})())?.return;
const ARRAY_ITERATOR_NEXT = Object.getPrototypeOf([][Symbol.iterator]())?.next;
const STRING_ITERATOR_NEXT = Object.getPrototypeOf(''[Symbol.iterator]())?.next;
const REGEXP_STRING_ITERATOR_NEXT = Object.getPrototypeOf(
  'a'.matchAll(/a/g)
)?.next;

const WEB_PROBES: ReadonlyArray<() => unknown> = [
  URL_HREF,
  URL_SEARCH_PARAMS_TO_STRING,
  ABORT_SIGNAL_ABORTED,
  ABORT_CONTROLLER_SIGNAL,
  BLOB_SIZE,
  TEXT_ENCODER_ENCODING,
  TEXT_DECODER_ENCODING,
  DOM_EXCEPTION_NAME,
  ARRAY_ITERATOR_NEXT,
  STRING_ITERATOR_NEXT,
  REGEXP_STRING_ITERATOR_NEXT,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const FALLBACK_JS_PROBES: ReadonlyArray<() => unknown> = [
  MAP_ITERATOR_NEXT,
  SET_ITERATOR_NEXT,
  GENERATOR_RETURN,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const WEB_SLOT_CLEARED = new WeakSet<object>();

interface NodeUtilExtraTypes {
  isNativeError?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
}

const NODE_UTIL_TYPES: NodeUtilExtraTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilExtraTypes | undefined;
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util/types')
      : undefined;
  } catch {
    return undefined;
  }
})();

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function hasExtraWebOrHostBrand(value: object): boolean {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  if (REFLECT_APPLY(WEAK_SET_HAS, WEB_SLOT_CLEARED, [value])) return false;
  let savedLimit: unknown;
  let canRestore = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (desc && desc.writable && hasOwn(desc, 'value')) {
      savedLimit = desc.value;
      (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
      canRestore = true;
    }
  } catch {
    canRestore = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      for (const fn of FALLBACK_JS_PROBES) {
        try {
          REFLECT_APPLY(fn, value, []);
          return true;
        } catch {
          // Not this iterator/generator built-in.
        }
      }
    }
    for (const fn of WEB_PROBES) {
      try {
        REFLECT_APPLY(fn, value, []);
        return true;
      } catch {
        // Not this Web API or iterator built-in.
      }
    }
  } finally {
    if (canRestore) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = savedLimit;
      } catch {
        // Ignore if non-writable.
      }
    }
  }
  try {
    if (!NODE_UTIL_TYPES?.isProxy?.(value)) {
      REFLECT_APPLY(WEAK_SET_ADD, WEB_SLOT_CLEARED, [value]);
    }
  } catch {
    // Ignore cache failure.
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (proto !== null && hasOwn(proto, Symbol.toStringTag)) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasBuiltInSlot(value)) return false;
    return !hasExtraWebOrHostBrand(value);
  } catch {
    return false;
  }
}

function readUint8ArrayView(bytes: unknown): Uint8Array | null {
  if (
    !bytes ||
    typeof bytes !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, bytes, []) !== 'Uint8Array') {
      return null;
    }
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      bytes,
      []
    ) as ArrayBufferLike;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
          return null;
        }
      } catch {
        // SharedArrayBuffer does not implement detached.
      }
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, bytes, [0, 0, 0]);
    }
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      bytes,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      bytes,
      []
    ) as number;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    return null;
  }
}

function readOwnField(
  obj: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  try {
    return hasOwn(obj, key) ? obj[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function readDenseEncodedTerms(
  terms: unknown,
  maxBytes: number
): { terms: string[]; encoded: Uint8Array[] } {
  let isArr = false;
  try {
    isArr = Array.isArray(terms);
  } catch {
    isArr = false;
  }
  if (!isArr) throw new Error('Expected VQF lexicon terms.');
  const arr = terms as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error('Expected VQF lexicon terms.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Expected VQF lexicon terms.');
  }
  if (len > 0) {
    let firstOwn = false;
    let lastOwn = false;
    try {
      firstOwn = hasOwn(arr, 0);
      lastOwn = hasOwn(arr, len - 1);
    } catch {
      throw new Error('VQF lexicon terms must not be sparse.');
    }
    if (!firstOwn || !lastOwn) {
      throw new Error('VQF lexicon terms must not be sparse.');
    }
  }
  const snapshotTerms: string[] = [];
  const encoded: Uint8Array[] = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let item: unknown;
    try {
      present = hasOwn(arr, i);
      item = present ? arr[i] : undefined;
    } catch {
      throw new Error('VQF lexicon terms could not be read.');
    }
    if (!present) {
      throw new Error('VQF lexicon terms must not be sparse.');
    }
    const bytes = encodeString(item as string, maxBytes);
    snapshotTerms.push(item as string);
    encoded.push(bytes);
  }
  try {
    if (!Object.is(arr.length, len)) {
      throw new Error('VQF lexicon terms length changed during read.');
    }
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error('Expected VQF lexicon terms.');
  }
  return { terms: snapshotTerms, encoded };
}

function readMaxBytes(options: Record<string, unknown>): number {
  const raw = readOwnField(
    options,
    'maxBytes',
    'Expected VQF lexicon options.'
  );
  const maxBytes = raw !== undefined ? raw : 512 * 1024 * 1024;
  if (typeof maxBytes === 'number' && Object.is(maxBytes, -0)) {
    throw new RangeError('Invalid VQF buffer limit.');
  }
  checkBufferLimit(maxBytes as number);
  return maxBytes as number;
}

export function requirePageSize(pageSize: number): number {
  if (
    typeof pageSize !== 'number' ||
    !Number.isSafeInteger(pageSize) ||
    Object.is(pageSize, -0) ||
    pageSize < 1 ||
    pageSize > MAX_VQF_LEXICON_PAGE_SIZE
  ) {
    throw new RangeError('Invalid VQF lexicon page size.');
  }
  return pageSize;
}

function sharedPrefixLengthRaw(left: Uint8Array, right: Uint8Array): number {
  const length = Math.min(left.length, right.length);
  let index = 0;
  while (index < length && left[index] === right[index]) index++;
  return index;
}

export function sharedPrefixLength(
  left: Uint8Array,
  right: Uint8Array
): number {
  const leftView = readUint8ArrayView(left);
  const rightView = readUint8ArrayView(right);
  if (!leftView || !rightView) {
    throw new TypeError('Expected VQF lexicon term bytes.');
  }
  return sharedPrefixLengthRaw(leftView, rightView);
}

export function encodeFrontCodedPage(
  terms: string[],
  maxBytes: number
): Uint8Array {
  if (typeof maxBytes === 'number' && Object.is(maxBytes, -0)) {
    throw new RangeError('Invalid VQF buffer limit.');
  }
  checkBufferLimit(maxBytes);
  const { encoded } = readDenseEncodedTerms(terms, maxBytes);
  if (encoded.length === 0) {
    throw new Error('VQF lexicon page requires at least one term.');
  }
  const writer = new VqfByteWriter(maxBytes);
  writer.writeUVarint(encoded[0].length);
  writer.writeBytes(encoded[0]);
  for (let i = 1; i < encoded.length; i++) {
    if (compareBytes(encoded[i - 1], encoded[i]) >= 0) {
      throw new Error('VQF lexicon page terms are not strictly sorted.');
    }
    const shared = sharedPrefixLengthRaw(encoded[i - 1], encoded[i]);
    writer.writeUVarint(shared);
    const suffix = encoded[i].subarray(shared);
    writer.writeUVarint(suffix.length);
    writer.writeBytes(suffix);
  }
  return writer.finish();
}

export function decodeFrontCodedPage(
  bytes: Uint8Array,
  options: { pageSize: number; maxBytes?: number } = {
    pageSize: DEFAULT_VQF_LEXICON_PAGE_SIZE,
  }
): string[] {
  if (!isPlainObject(options)) {
    throw new Error('Expected VQF lexicon decode options.');
  }
  const pageSize = requirePageSize(
    readOwnField(
      options,
      'pageSize',
      'Expected VQF lexicon decode options.'
    ) as number
  );
  const maxBytes = readMaxBytes(options);
  const view = readUint8ArrayView(bytes);
  if (!view) {
    throw new Error('Expected VQF lexicon page bytes.');
  }
  if (view.byteLength > maxBytes) {
    throw new RangeError('VQF lexicon page exceeds the byte limit.');
  }
  const reader = new VqfByteReader(view, maxBytes);
  const firstLength = reader.readUVarintNumber(reader.remaining);
  let previous = reader.readBytes(firstLength);
  const terms = [decodeString(previous)];
  while (reader.remaining > 0) {
    if (terms.length >= pageSize) {
      throw new Error('VQF lexicon page exceeds its term limit.');
    }
    const shared = reader.readUVarintNumber(previous.length);
    if (shared > previous.length) {
      throw new RangeError(
        'VQF lexicon shared prefix exceeds the previous term.'
      );
    }
    const suffix = reader.readBytes(reader.readUVarintNumber(reader.remaining));
    const current = new Uint8Array(shared + suffix.length);
    current.set(previous.subarray(0, shared));
    current.set(suffix, shared);
    if (compareBytes(previous, current) >= 0) {
      throw new Error('VQF lexicon page terms are not strictly sorted.');
    }
    terms.push(decodeString(current));
    previous = current;
  }
  reader.assertFinished();
  return terms;
}

export function encodeLexiconPages(
  terms: string[],
  options: { pageSize?: number; maxBytes?: number } = {}
): VqfEncodedLexiconPages {
  if (!isPlainObject(options)) {
    throw new Error('Expected VQF lexicon encode options.');
  }
  const rawPageSizeField = readOwnField(
    options,
    'pageSize',
    'Expected VQF lexicon encode options.'
  );
  const rawPageSize =
    rawPageSizeField !== undefined
      ? rawPageSizeField
      : DEFAULT_VQF_LEXICON_PAGE_SIZE;
  const pageSize = requirePageSize(rawPageSize as number);
  const maxBytes = readMaxBytes(options);
  const { terms: denseTerms, encoded: encodedTerms } = readDenseEncodedTerms(
    terms,
    maxBytes
  );
  for (let i = 1; i < encodedTerms.length; i++) {
    if (compareBytes(encodedTerms[i - 1], encodedTerms[i]) >= 0) {
      throw new Error('VQF lexicon terms are not strictly sorted.');
    }
  }
  const directory: VqfLexiconPageDirectoryEntry[] = [];
  const parts: Uint8Array[] = [];
  let offset = 0;
  for (let start = 0; start < denseTerms.length; start += pageSize) {
    const pageTerms = denseTerms.slice(start, start + pageSize);
    const encoded = encodeFrontCodedPage(pageTerms, maxBytes - offset);
    directory.push({
      firstTerm: pageTerms[0],
      firstTermBytes: encodedTerms[start].slice(),
      offset,
      length: encoded.length,
    });
    parts.push(encoded);
    offset += encoded.length;
    if (offset > maxBytes) {
      throw new RangeError('VQF lexicon pages exceed the byte limit.');
    }
  }
  const pages = new Uint8Array(offset);
  let cursor = 0;
  for (const part of parts) {
    pages.set(part, cursor);
    cursor += part.length;
  }
  return {
    pageSize,
    termCount: denseTerms.length,
    directory,
    pages,
  };
}

export function lookupLexiconPage(
  directory: readonly VqfLexiconPageDirectoryEntry[],
  termBytes: Uint8Array
): number {
  let isArr = false;
  try {
    isArr = Array.isArray(directory);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  const termView = readUint8ArrayView(termBytes);
  if (!termView) {
    throw new TypeError('Expected VQF lexicon term bytes.');
  }
  let low = 0;
  let rawHigh: unknown;
  try {
    rawHigh = directory.length;
  } catch {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  if (
    typeof rawHigh !== 'number' ||
    !Number.isSafeInteger(rawHigh) ||
    rawHigh < 0 ||
    Object.is(rawHigh, -0)
  ) {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  let high: number = rawHigh;
  while (low < high) {
    const mid = (low + high) >>> 1;
    let present = false;
    let entry: unknown;
    try {
      present = hasOwn(directory, mid);
      entry = present ? directory[mid] : undefined;
    } catch {
      throw new Error('VQF lexicon directory could not be read.');
    }
    if (!present || !isPlainObject(entry)) {
      throw new Error('VQF lexicon directory must not be sparse.');
    }
    const firstTermBytes = readUint8ArrayView(
      readOwnField(
        entry,
        'firstTermBytes',
        'VQF lexicon directory could not be read.'
      )
    );
    if (!firstTermBytes) {
      throw new RangeError('Invalid VQF lexicon page directory bounds.');
    }
    if (compareBytes(firstTermBytes, termView) <= 0) {
      low = mid + 1;
    } else high = mid;
  }
  return low - 1;
}

export function lookupLexiconTerm(
  encoded: VqfEncodedLexiconPages,
  term: string,
  options: { maxBytes?: number } = {}
): number | undefined {
  if (!isPlainObject(encoded) || !isPlainObject(options)) {
    throw new Error('Expected VQF lexicon lookup inputs.');
  }
  const maxBytes = readMaxBytes(options);
  const pagesView = readUint8ArrayView(
    readOwnField(encoded, 'pages', 'Expected encoded VQF lexicon pages.')
  );
  const directory = readOwnField(
    encoded,
    'directory',
    'Expected encoded VQF lexicon pages.'
  );
  let isDirArr = false;
  try {
    isDirArr = Array.isArray(directory);
  } catch {
    isDirArr = false;
  }
  if (!pagesView || !isDirArr) {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  const pageSize = requirePageSize(
    readOwnField(
      encoded,
      'pageSize',
      'Expected encoded VQF lexicon pages.'
    ) as number
  );
  const dirArr = directory as readonly VqfLexiconPageDirectoryEntry[];
  let dirLen: unknown;
  try {
    dirLen = dirArr.length;
  } catch {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  if (
    typeof dirLen !== 'number' ||
    !Number.isSafeInteger(dirLen) ||
    dirLen < 0 ||
    Object.is(dirLen, -0)
  ) {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  if (dirLen === 0) return undefined;
  const termBytes = encodeString(term, maxBytes);
  const pageIndex = lookupLexiconPage(dirArr, termBytes);
  if (pageIndex < 0) return undefined;
  let entryPresent = false;
  let entry: unknown;
  try {
    entryPresent = hasOwn(dirArr, pageIndex);
    entry = entryPresent ? dirArr[pageIndex] : undefined;
  } catch {
    throw new Error('VQF lexicon directory could not be read.');
  }
  if (!entryPresent) {
    throw new Error('VQF lexicon directory must not be sparse.');
  }
  if (!isPlainObject(entry)) {
    throw new RangeError('Invalid VQF lexicon page directory bounds.');
  }
  const offset = readOwnField(
    entry,
    'offset',
    'Invalid VQF lexicon page directory bounds.'
  );
  const length = readOwnField(
    entry,
    'length',
    'Invalid VQF lexicon page directory bounds.'
  );
  const firstTerm = readOwnField(
    entry,
    'firstTerm',
    'Invalid VQF lexicon page directory bounds.'
  );
  if (
    typeof offset !== 'number' ||
    typeof length !== 'number' ||
    typeof firstTerm !== 'string' ||
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(length) ||
    Object.is(offset, -0) ||
    Object.is(length, -0) ||
    offset < 0 ||
    length < 0 ||
    offset > pagesView.byteLength ||
    length > pagesView.byteLength - offset
  ) {
    throw new RangeError('Invalid VQF lexicon page directory bounds.');
  }
  const page = decodeFrontCodedPage(
    pagesView.subarray(offset, offset + length),
    { pageSize, maxBytes }
  );
  if (page.length === 0 || page[0] !== firstTerm) {
    throw new Error('VQF lexicon page does not match its directory entry.');
  }
  for (let i = 0; i < page.length; i++) {
    if (page[i] === term) return pageIndex * pageSize + i;
  }
  return undefined;
}
