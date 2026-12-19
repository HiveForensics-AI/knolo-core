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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
  if (TYPED_ARRAY_TO_STRING_TAG.call(bytes) !== 'Uint8Array') return null;
  try {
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
  if (!Array.isArray(terms)) throw new Error('Expected VQF lexicon terms.');
  const encoded: Uint8Array[] = [];
  for (let i = 0; i < terms.length; i++) {
    if (!hasOwn(terms, i)) {
      throw new Error('VQF lexicon terms must not be sparse.');
    }
    encoded.push(encodeString(terms[i], maxBytes));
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
