/*
 * indexer.ts
 *
 * Implements a basic inverted index builder. Given an array of blocks, it
 * produces a lexicon mapping each unique term to a term identifier and a
 * flattened postings array. This representation is intentionally naïve to
 * prioritise clarity and portability over maximum compression. The pack
 * builder can later swap this implementation for a more compact format.
 */

import { tokenize } from './tokenize.js';

export type Block = { id: number; text: string; heading?: string };

export type IndexBuildResult = {
  lexicon: Array<[string, number]>;
  postings: Uint32Array;
};

const MAX_UINT32 = 4_294_967_295;
const MAX_BLOCK_ID = 4_294_967_294;
const MAX_TOKEN_POS = 4_294_967_294;
const MAX_BLOCKS = 1_000_000;

const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER = typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const SENTINEL_TARGET = {};
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (WEAK_REF_DEREF) { try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ } }
  if (FINALIZATION_REGISTRY_UNREGISTER) { try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch { /* not FinalizationRegistry */ } }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isUsableBlockObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function readOwnProperty(target: object, key: PropertyKey): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false };
  }
  if (!desc) return { ok: true, present: false, value: undefined };
  if (reflectApply(hasOwn, desc, ['value'])) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return {
        ok: true,
        present: true,
        value: reflectApply(desc.get, target, []),
      };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function readSafeArrayLength(
  array: object
): { ok: true; value: number } | { ok: false } {
  const read = readOwnProperty(array, 'length');
  if (!read.ok || !read.present) return { ok: false };
  const len = read.value;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    return { ok: false };
  }
  return { ok: true, value: len };
}

/**
 * Build an inverted index from an array of blocks. The postings list format
 * encodes, for each term, a header containing the termId, followed by
 * sequences of blockId and positions for that term, with zeros as delimiters.
 * The structure looks like:
 *
 *     [termId, blockId+1, pos+1, pos+1, 0, blockId+1, pos+1, 0, 0, termId, ...]
 *
 * Block IDs are stored as bid+1 so that 0 can remain a sentinel delimiter.
 * Positions are also stored as pos+1 for the same reason. Each block section
 * ends with a 0, and each term section ends with a 0. The entire array can be
 * streamed sequentially without needing to know the sizes of individual lists
 * ahead of time.
 */
export function buildIndex(blocks: Block[]): IndexBuildResult {
  if (!isArraySafe(blocks)) {
    throw new TypeError('Blocks must be an array.');
  }
  const lenRead = readSafeArrayLength(blocks);
  if (!lenRead.ok) {
    throw new TypeError('Blocks length must be a non-negative safe integer.');
  }
  const blockCount = lenRead.value;
  if (blockCount > MAX_BLOCKS) {
    throw new RangeError('Blocks length exceeds maximum supported limit.');
  }

  // Map term to termId and interim map of termId -> blockId -> positions
  const term2id = new Map<string, number>();
  const termBlockPositions: Map<number, Map<number, number[]>> = new Map();

  const getTermId = (t: string): number => {
    let id = term2id.get(t);
    if (id === undefined) {
      if (term2id.size >= MAX_UINT32) {
        throw new RangeError('Lexicon size exceeds Uint32 limit.');
      }
      id = term2id.size + 1; // term IDs start at 1
      term2id.set(t, id);
    }
    return id;
  };

  // Build a local term frequency map per block, then populate the global map
  const seenBlockIds = new Set<number>();
  for (let index = 0; index < blockCount; index += 1) {
    const entryRead = readOwnProperty(blocks, String(index));
    if (!entryRead.ok) {
      throw new TypeError('Block entry could not be read.');
    }
    if (!entryRead.present) {
      throw new TypeError('Blocks must be a dense array.');
    }
    const block = entryRead.value;
    if (!isUsableBlockObject(block)) {
      throw new TypeError('Each block must be an object.');
    }
    const idRead = readOwnProperty(block, 'id');
    const textRead = readOwnProperty(block, 'text');
    if (!idRead.ok || !textRead.ok) {
      throw new TypeError('Block properties could not be read.');
    }
    if (!idRead.present || !textRead.present) {
      throw new TypeError('Each block must have own id and text properties.');
    }
    const afterLen = readSafeArrayLength(blocks);
    if (!afterLen.ok || afterLen.value !== blockCount) {
      throw new TypeError('Blocks array length changed during indexing.');
    }
    // Block IDs are stored as id + 1 in a Uint32Array with 0 as the
    // delimiter, so id must leave room for the +1 without wrapping to 0.
    const blockId: unknown = idRead.value;
    if (
      typeof blockId !== 'number' ||
      !Number.isSafeInteger(blockId) ||
      Object.is(blockId, -0) ||
      blockId < 0 ||
      blockId > MAX_BLOCK_ID
    ) {
      throw new RangeError('Block ID must be a non-negative safe integer.');
    }
    if (seenBlockIds.has(blockId)) {
      throw new RangeError(`Duplicate block ID: ${blockId}.`);
    }
    seenBlockIds.add(blockId);
    const text: unknown = textRead.value;
    if (typeof text !== 'string') {
      throw new TypeError('Block text must be a string.');
    }
    const toks = tokenize(text);
    const perTermPositions = new Map<number, number[]>();
    for (const tk of toks) {
      if (
        !Number.isSafeInteger(tk.pos) ||
        Object.is(tk.pos, -0) ||
        tk.pos < 0 ||
        tk.pos > MAX_TOKEN_POS
      ) {
        throw new RangeError('Token position exceeds Uint32 postings limit.');
      }
      const termId = getTermId(tk.term);
      let positions = perTermPositions.get(termId);
      if (!positions) {
        positions = [];
        perTermPositions.set(termId, positions);
      }
      positions.push(tk.pos);
    }
    // Merge into global structure
    for (const [tid, positions] of perTermPositions) {
      let blockMap = termBlockPositions.get(tid);
      if (!blockMap) {
        blockMap = new Map();
        termBlockPositions.set(tid, blockMap);
      }
      blockMap.set(blockId, positions);
    }
  }

  // Pre-compute exact postings length so we can fill Uint32Array directly
  // without intermediate array growth or call-stack overflow from spreading
  // large position lists into push().
  let totalLength = 0;
  for (const blockMap of termBlockPositions.values()) {
    totalLength += 2; // termId + end-of-term delimiter
    for (const positions of blockMap.values()) {
      totalLength += positions.length + 2; // (blockId+1) + positions + end-of-block delimiter
    }
  }
  const postings = new Uint32Array(totalLength);
  let offset = 0;
  for (const [tid, blockMap] of termBlockPositions) {
    postings[offset++] = tid;
    for (const [bid, positions] of blockMap) {
      postings[offset++] = bid + 1;
      for (let i = 0; i < positions.length; i++) {
        postings[offset++] = positions[i] + 1;
      }
      postings[offset++] = 0;
    }
    postings[offset++] = 0; // end of term
  }
  // Convert lexicon to array for serialization
  const lexicon = Array.from(term2id.entries());
  return { lexicon, postings };
}
