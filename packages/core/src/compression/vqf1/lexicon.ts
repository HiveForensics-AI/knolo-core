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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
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
const PROMISE_THEN = Promise.prototype.then;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError(v: unknown): boolean }).isError
    : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const NOOP = (): void => {};
const BRAND_PROBE_KEY = {};

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (value instanceof Error) return true;
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    // not a RegExp
  }
  if (MAP_SIZE_GETTER) {
    try {
      MAP_SIZE_GETTER.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE_GETTER) {
    try {
      SET_SIZE_GETTER.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value, BRAND_PROBE_KEY);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value, BRAND_PROBE_KEY);
    return true;
  } catch {
    // not a WeakSet
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a DataView
    }
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, BRAND_PROBE_KEY);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    BIGINT_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed BigInt
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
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
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (proto !== null && HAS_OWN.call(proto, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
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
    if (TYPED_ARRAY_TO_STRING_TAG.call(bytes) !== 'Uint8Array') return null;
    return new Uint8Array(
      TYPED_ARRAY_BUFFER.call(bytes),
      TYPED_ARRAY_BYTE_OFFSET.call(bytes),
      TYPED_ARRAY_BYTE_LENGTH.call(bytes)
    );
  } catch {
    return null;
  }
}

function readDenseEncodedTerms(terms: unknown, maxBytes: number): Uint8Array[] {
  let isArr = false;
  try {
    isArr = Array.isArray(terms);
  } catch {
    isArr = false;
  }
  if (!isArr) throw new Error('Expected VQF lexicon terms.');
  const arr = terms as unknown[];
  const encoded: Uint8Array[] = [];
  for (let i = 0; i < arr.length; i++) {
    if (!hasOwn(arr, i)) {
      throw new Error('VQF lexicon terms must not be sparse.');
    }
    encoded.push(encodeString(arr[i] as string, maxBytes));
  }
  return encoded;
}

function readMaxBytes(options: Record<string, unknown>): number {
  const maxBytes =
    hasOwn(options, 'maxBytes') && options.maxBytes !== undefined
      ? options.maxBytes
      : 512 * 1024 * 1024;
  checkBufferLimit(maxBytes as number);
  return maxBytes as number;
}

export function requirePageSize(pageSize: number): number {
  if (
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > MAX_VQF_LEXICON_PAGE_SIZE
  ) {
    throw new RangeError('Invalid VQF lexicon page size.');
  }
  return pageSize;
}

export function sharedPrefixLength(
  left: Uint8Array,
  right: Uint8Array
): number {
  const length = Math.min(left.length, right.length);
  let index = 0;
  while (index < length && left[index] === right[index]) index++;
  return index;
}

export function encodeFrontCodedPage(
  terms: string[],
  maxBytes: number
): Uint8Array {
  if (!Array.isArray(terms) || terms.length === 0) {
    throw new Error('VQF lexicon page requires at least one term.');
  }
  checkBufferLimit(maxBytes);
  const writer = new VqfByteWriter(maxBytes);
  const encoded = readDenseEncodedTerms(terms, maxBytes);
  writer.writeUVarint(encoded[0].length);
  writer.writeBytes(encoded[0]);
  for (let i = 1; i < encoded.length; i++) {
    if (compareBytes(encoded[i - 1], encoded[i]) >= 0) {
      throw new Error('VQF lexicon page terms are not strictly sorted.');
    }
    const shared = sharedPrefixLength(encoded[i - 1], encoded[i]);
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
    (hasOwn(options, 'pageSize') ? options.pageSize : undefined) as number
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
  const rawPageSize =
    hasOwn(options, 'pageSize') && options.pageSize !== undefined
      ? options.pageSize
      : DEFAULT_VQF_LEXICON_PAGE_SIZE;
  const pageSize = requirePageSize(rawPageSize as number);
  const maxBytes = readMaxBytes(options);
  const encodedTerms = readDenseEncodedTerms(terms, maxBytes);
  for (let i = 1; i < encodedTerms.length; i++) {
    if (compareBytes(encodedTerms[i - 1], encodedTerms[i]) >= 0) {
      throw new Error('VQF lexicon terms are not strictly sorted.');
    }
  }
  const directory: VqfLexiconPageDirectoryEntry[] = [];
  const parts: Uint8Array[] = [];
  let offset = 0;
  for (let start = 0; start < terms.length; start += pageSize) {
    const pageTerms = terms.slice(start, start + pageSize);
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
    termCount: terms.length,
    directory,
    pages,
  };
}

export function lookupLexiconPage(
  directory: readonly VqfLexiconPageDirectoryEntry[],
  termBytes: Uint8Array
): number {
  let low = 0;
  let high = directory.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (compareBytes(directory[mid].firstTermBytes, termBytes) <= 0) {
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
    hasOwn(encoded, 'pages') ? encoded.pages : undefined
  );
  const directory = hasOwn(encoded, 'directory')
    ? encoded.directory
    : undefined;
  if (!pagesView || !Array.isArray(directory)) {
    throw new Error('Expected encoded VQF lexicon pages.');
  }
  const pageSize = requirePageSize(
    (hasOwn(encoded, 'pageSize') ? encoded.pageSize : undefined) as number
  );
  if (directory.length === 0) return undefined;
  const termBytes = encodeString(term, maxBytes);
  const pageIndex = lookupLexiconPage(directory, termBytes);
  if (pageIndex < 0) return undefined;
  if (!hasOwn(directory, pageIndex)) {
    throw new Error('VQF lexicon directory must not be sparse.');
  }
  const entry = directory[pageIndex];
  if (
    !isPlainObject(entry) ||
    !hasOwn(entry, 'offset') ||
    !hasOwn(entry, 'length') ||
    !hasOwn(entry, 'firstTerm') ||
    typeof entry.offset !== 'number' ||
    typeof entry.length !== 'number' ||
    typeof entry.firstTerm !== 'string' ||
    !Number.isSafeInteger(entry.offset) ||
    !Number.isSafeInteger(entry.length) ||
    entry.offset < 0 ||
    entry.length < 0 ||
    entry.offset > pagesView.byteLength ||
    entry.length > pagesView.byteLength - entry.offset
  ) {
    throw new RangeError('Invalid VQF lexicon page directory bounds.');
  }
  const page = decodeFrontCodedPage(
    pagesView.subarray(entry.offset, entry.offset + entry.length),
    { pageSize, maxBytes }
  );
  if (page.length === 0 || page[0] !== entry.firstTerm) {
    throw new Error('VQF lexicon page does not match its directory entry.');
  }
  for (let i = 0; i < page.length; i++) {
    if (page[i] === term) return pageIndex * pageSize + i;
  }
  return undefined;
}
