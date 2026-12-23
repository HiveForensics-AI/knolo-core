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
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};
const MAX_DELIMITED_UINT32 = 4_294_967_294;

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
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
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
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
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

export function buildIndex(blocks: Block[]): IndexBuildResult {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(blocks);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError('Blocks must be an array.');
  }
  const blockLen = blocks.length;
  if (
    typeof blockLen !== 'number' ||
    !Number.isSafeInteger(blockLen) ||
    blockLen < 0 ||
    Object.is(blockLen, -0)
  ) {
    throw new RangeError(
      'Blocks array length must be a non-negative safe integer.'
    );
  }
  // Map term to termId and interim map of termId -> blockId -> positions
  const term2id = new Map<string, number>();
  const termBlockPositions: Map<number, Map<number, number[]>> = new Map();

  const getTermId = (t: string): number => {
    let id = term2id.get(t);
    if (id === undefined) {
      id = term2id.size + 1; // term IDs start at 1
      if (id > 0xffffffff) {
        throw new RangeError('Index lexicon exceeds Uint32 term ID capacity.');
      }
      term2id.set(t, id);
    }
    return id;
  };

  // Build a local term frequency map per block, then populate the global map
  const seenBlockIds = new Set<number>();
  for (let index = 0; index < blockLen; index += 1) {
    if (!REFLECT_APPLY(HAS_OWN, blocks, [index])) {
      throw new TypeError('Blocks must be a dense array.');
    }
    const block = blocks[index];
    if (blocks.length !== blockLen) {
      throw new TypeError('Blocks array mutated during indexing.');
    }
    if (!isPlainRecord(block)) {
      throw new TypeError('Each block must be a plain object.');
    }
    if (
      !REFLECT_APPLY(HAS_OWN, block, ['id']) ||
      !REFLECT_APPLY(HAS_OWN, block, ['text'])
    ) {
      throw new TypeError('Each block must have own id and text properties.');
    }
    // Block IDs are stored as id + 1 in a Uint32Array with 0 as the
    // delimiter, so id must leave room for the +1 without wrapping to 0.
    const blockId: unknown = block.id;
    if (blocks.length !== blockLen) {
      throw new TypeError('Blocks array mutated during indexing.');
    }
    if (
      typeof blockId !== 'number' ||
      !Number.isSafeInteger(blockId) ||
      Object.is(blockId, -0) ||
      blockId < 0 ||
      blockId > MAX_DELIMITED_UINT32
    ) {
      throw new RangeError('Block ID must be a non-negative safe integer.');
    }
    if (seenBlockIds.has(blockId)) {
      throw new RangeError(`Duplicate block ID: ${blockId}.`);
    }
    seenBlockIds.add(blockId);
    const text: unknown = block.text;
    if (blocks.length !== blockLen) {
      throw new TypeError('Blocks array mutated during indexing.');
    }
    if (typeof text !== 'string') {
      throw new TypeError('Block text must be a string.');
    }
    const toks = tokenize(text);
    const perTermPositions = new Map<number, number[]>();
    for (const tk of toks) {
      if (
        typeof tk.pos !== 'number' ||
        !Number.isSafeInteger(tk.pos) ||
        Object.is(tk.pos, -0) ||
        tk.pos < 0 ||
        tk.pos > MAX_DELIMITED_UINT32
      ) {
        throw new RangeError(
          'Token position must be a non-negative Uint32-safe integer.'
        );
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
