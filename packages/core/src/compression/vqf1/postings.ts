import { digestBytes, digestDomain } from '../../cbor.js';
import type { Pack } from '../../pack.runtime.js';
import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  createLegacyLexicalPostingsReader,
  type LexicalPosting,
  type LexicalPostingsReadOptions,
  type LexicalPostingsReader,
  type LexicalPostingsStats,
} from './lexical_postings.js';
import {
  DEFAULT_VQF_LEXICON_PAGE_SIZE,
  decodeFrontCodedPage,
  encodeLexiconPages,
  lookupLexiconTerm,
  requirePageSize,
  type VqfEncodedLexiconPages,
} from './lexicon.js';
import {
  factorLexicalPhrases,
  mergePhrasePositions,
  resolveVqfPhraseOptions,
  VQF_LEXICAL_PHRASE_FLAG,
  type VqfCompressionProfile,
  type VqfFactoredPhrases,
  type VqfPhraseFactoringOptions,
  type VqfPhraseReference,
  type VqfResolvedPhraseParameters,
  type VqfSelectedPhrase,
} from './phrase_factor.js';
import { compareBytes, decodeString, encodeString } from './table_utils.js';

export {
  VQF_LEXICAL_PHRASE_FLAG,
  VQF_PHRASE_PROFILE_DEFAULTS,
  resolveVqfPhraseOptions,
  type VqfCompressionProfile,
  type VqfPhraseFactoringOptions,
} from './phrase_factor.js';

const LEXICAL_INDEX_CODEC_VERSION = 1;
export const DEFAULT_VQF_MICROBLOCK_TARGET_BYTES = 65536;

export type VqfLexicalDocument = {
  blockId: number;
  positions: number[];
};

export type VqfLexicalStream = {
  termId: number;
  term: string;
  documents: VqfLexicalDocument[];
};

export type VqfLexicalIndexLimits = {
  maxTerms?: number;
  maxDocuments?: number;
  maxPositions?: number;
  maxBytes?: number;
  maxPhrases?: number;
};

export type VqfLexicalIndexOptions = {
  pageSize?: number;
  microblockTargetBytes?: number;
  limits?: VqfLexicalIndexLimits;
  profile?: VqfCompressionProfile;
  phraseFactoring?: boolean | VqfPhraseFactoringOptions;
};

export type VqfLexicalIndexStatistics = {
  termCount: number;
  documentPostingCount: number;
  positionCount: number;
  pageCount: number;
  pageSize: number;
  microblockCount: number;
  microblockTargetBytes: number;
  lexiconBytes: number;
  postingStreamBytes: number;
  physicalBytes: number;
  v4PostingsBytes: number;
  v4LexiconBytes: number;
  profile: VqfCompressionProfile;
  phraseCount: number;
  phraseStreamBytes: number;
  phraseBytesSaved: number;
};

export type VqfEncodedLexicalIndex = {
  bytes: Uint8Array;
  statistics: VqfLexicalIndexStatistics;
  streams: VqfLexicalStream[];
};

type IndexLimits = {
  maxTerms: number;
  maxDocuments: number;
  maxPositions: number;
  maxBytes: number;
  maxPhrases: number;
};

type DirectoryEntry = {
  termId: number;
  term: string;
  offset: number;
  length: number;
  documentFrequency: number;
};

type MicroblockEntry = {
  firstOrdinal: number;
  lastOrdinal: number;
  offset: number;
  length: number;
  digest: Uint8Array;
};

type ParsedLexicalIndex = {
  pageSize: number;
  microblockTargetBytes: number;
  lexicon: VqfEncodedLexiconPages;
  streamOrder: number[];
  directory: DirectoryEntry[];
  microblocks: MicroblockEntry[];
  postingStream: Uint8Array;
  streams: VqfLexicalStream[];
  statistics: VqfLexicalIndexStatistics;
  phraseParameters?: VqfResolvedPhraseParameters;
  phrases: VqfSelectedPhrase[];
  phraseStream: Uint8Array;
  phraseDirectory: Array<{
    termOrdinals: number[];
    offset: number;
    length: number;
    documentFrequency: number;
  }>;
  termReferences: Map<number, VqfPhraseReference[]>;
};

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      if (mod && mod.types && typeof mod.types.isNativeError === 'function') {
        return mod.types;
      }
    }
  } catch {
    // non-Node or older Node runtime; fall back to pure ECMAScript probes
  }
  return undefined;
})();

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const REFLECT_APPLY = Reflect.apply;
const NOOP = (): void => {};
const WEAK_PROBE: object = {};

const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as (
  this: unknown,
  target: number,
  start: number,
  end?: number
) => unknown;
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

const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const MAP_ENTRIES = Map.prototype.entries;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

const ARRAY_ITERATOR_PROTO = OBJ_GET_PROTO([][Symbol.iterator]());
const STRING_ITERATOR_PROTO = OBJ_GET_PROTO(''[Symbol.iterator]());
const REGEXP_STRING_ITERATOR_PROTO = OBJ_GET_PROTO('a'.matchAll(/a/g));
const MAP_ITERATOR_PROTO = OBJ_GET_PROTO(new Map().values());
const SET_ITERATOR_PROTO = OBJ_GET_PROTO(new Set().values());

const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((entry): entry is symbol => typeof entry === 'symbol')
);

function getProtoGetter(
  proto: unknown,
  key: PropertyKey
): ((this: unknown) => unknown) | undefined {
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

type SlotProbe = readonly [
  (this: unknown, ...args: never[]) => unknown,
  unknown[],
];

function makeVerifiedProbe(
  fn: unknown,
  args: unknown[],
  sampleFactory: () => object
): SlotProbe | undefined {
  if (typeof fn !== 'function') return undefined;
  const callable = fn as (this: unknown, ...a: never[]) => unknown;
  let sampleNull: object;
  let sampleObj: object;
  try {
    sampleNull = Object.setPrototypeOf(sampleFactory(), null);
    sampleObj = Object.setPrototypeOf(sampleFactory(), Object.prototype);
  } catch {
    return undefined;
  }
  const plainFixtures: object[] = [
    {},
    {
      name: 'x',
      message: 'y',
      code: 1,
      type: 't',
      locked: false,
      status: 200,
      method: 'GET',
      baseName: 'en',
      href: 'https://example.com/',
      aborted: false,
      size: 1,
      encoding: 'utf-8',
      readable: {},
      next: NOOP,
    },
  ];
  for (const plain of plainFixtures) {
    let rejected = false;
    try {
      REFLECT_APPLY(callable, plain, args);
    } catch {
      rejected = true;
    }
    if (!rejected) return undefined;
  }
  try {
    REFLECT_APPLY(callable, sampleNull, args);
    REFLECT_APPLY(callable, sampleObj, args);
    return [callable, args] as const;
  } catch {
    return undefined;
  }
}

const INTL_NS =
  typeof Intl === 'object' && Intl !== null
    ? (Intl as unknown as Record<string, unknown>)
    : undefined;
const INTL_SEGMENTER =
  typeof INTL_NS?.Segmenter === 'function'
    ? (INTL_NS.Segmenter as {
        prototype?: object;
        new (locale: string): object;
      })
    : undefined;

const BUILTIN_PROTOTYPES = new Set<object>(
  [
    RegExp.prototype,
    Date.prototype,
    Map.prototype,
    Set.prototype,
    WeakMap.prototype,
    WeakSet.prototype,
    typeof WeakRef === 'function' ? WeakRef.prototype : undefined,
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype
      : undefined,
    Promise.prototype,
    Error.prototype,
    ArrayBuffer.prototype,
    typeof SharedArrayBuffer === 'function'
      ? SharedArrayBuffer.prototype
      : undefined,
    DataView.prototype,
    TYPED_ARRAY_PROTO,
    ARRAY_ITERATOR_PROTO,
    STRING_ITERATOR_PROTO,
    REGEXP_STRING_ITERATOR_PROTO,
    MAP_ITERATOR_PROTO,
    SET_ITERATOR_PROTO,
    typeof URL === 'function' ? URL.prototype : undefined,
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype
      : undefined,
    typeof AbortSignal === 'function' ? AbortSignal.prototype : undefined,
    typeof AbortController === 'function'
      ? AbortController.prototype
      : undefined,
    typeof Blob === 'function' ? Blob.prototype : undefined,
    typeof TextEncoder === 'function' ? TextEncoder.prototype : undefined,
    typeof TextDecoder === 'function' ? TextDecoder.prototype : undefined,
    typeof DOMException === 'function' ? DOMException.prototype : undefined,
    typeof EventTarget === 'function' ? EventTarget.prototype : undefined,
    typeof Event === 'function' ? Event.prototype : undefined,
    typeof ReadableStream === 'function' ? ReadableStream.prototype : undefined,
    typeof WritableStream === 'function' ? WritableStream.prototype : undefined,
    typeof TransformStream === 'function'
      ? TransformStream.prototype
      : undefined,
    typeof Headers === 'function' ? Headers.prototype : undefined,
    typeof FormData === 'function' ? FormData.prototype : undefined,
    typeof Response === 'function' ? Response.prototype : undefined,
    typeof Request === 'function' ? Request.prototype : undefined,
    typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
      ? Intl.DateTimeFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
      ? Intl.Collator.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function'
      ? Intl.PluralRules.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
      ? Intl.RelativeTimeFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.ListFormat === 'function'
      ? Intl.ListFormat.prototype
      : undefined,
    INTL_SEGMENTER ? INTL_SEGMENTER.prototype : undefined,
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? Intl.DisplayNames.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Locale === 'function'
      ? Intl.Locale.prototype
      : undefined,
  ].filter((proto): proto is object =>
    Boolean(proto && typeof proto === 'object')
  )
);

const SLOT_PROBES: readonly SlotProbe[] = (() => {
  const probes: SlotProbe[] = [];
  const add = (probe: SlotProbe | undefined): void => {
    if (probe) probes.push(probe);
  };
  const addProtoGetters = (
    ctor: unknown,
    keys: readonly string[],
    sampleFactory: () => object
  ): void => {
    if (typeof ctor !== 'function') return;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto || typeof proto !== 'object') return;
    for (const key of keys) {
      const probe = makeVerifiedProbe(
        getProtoGetter(proto, key),
        [],
        sampleFactory
      );
      if (probe) {
        probes.push(probe);
        break;
      }
    }
    for (const sym of Object.getOwnPropertySymbols(proto)) {
      if (Symbol.keyFor(sym) !== undefined || WELL_KNOWN_SYMBOLS.has(sym)) {
        continue;
      }
      const probe = makeVerifiedProbe(
        getProtoGetter(proto, sym),
        [],
        sampleFactory
      );
      if (probe) probes.push(probe);
    }
  };

  if (typeof WeakRef === 'function') {
    add(makeVerifiedProbe(WeakRef.prototype.deref, [], () => new WeakRef({})));
  }
  if (typeof FinalizationRegistry === 'function') {
    add(
      makeVerifiedProbe(
        FinalizationRegistry.prototype.unregister,
        [WEAK_PROBE],
        () => new FinalizationRegistry(NOOP)
      )
    );
  }
  addProtoGetters(
    typeof URL === 'function' ? URL : undefined,
    ['href'],
    () => new URL('https://example.com')
  );
  if (typeof URLSearchParams === 'function') {
    add(
      makeVerifiedProbe(
        URLSearchParams.prototype.has,
        [''],
        () => new URLSearchParams('a=1')
      )
    );
  }
  addProtoGetters(
    typeof AbortSignal === 'function' ? AbortSignal : undefined,
    ['aborted'],
    () => new AbortController().signal
  );
  addProtoGetters(
    typeof AbortController === 'function' ? AbortController : undefined,
    ['signal'],
    () => new AbortController()
  );
  addProtoGetters(
    typeof Blob === 'function' ? Blob : undefined,
    ['size'],
    () => new Blob(['x'])
  );
  addProtoGetters(
    typeof TextEncoder === 'function' ? TextEncoder : undefined,
    ['encoding'],
    () => new TextEncoder()
  );
  addProtoGetters(
    typeof TextDecoder === 'function' ? TextDecoder : undefined,
    ['encoding'],
    () => new TextDecoder()
  );
  addProtoGetters(
    typeof DOMException === 'function' ? DOMException : undefined,
    ['name', 'message', 'code'],
    () => new DOMException('')
  );
  if (typeof EventTarget === 'function') {
    add(
      makeVerifiedProbe(
        EventTarget.prototype.removeEventListener,
        ['x', NOOP],
        () => new EventTarget()
      )
    );
    addProtoGetters(EventTarget, [], () => new EventTarget());
  }
  addProtoGetters(
    typeof Event === 'function' ? Event : undefined,
    ['type'],
    () => new Event('x')
  );
  addProtoGetters(
    typeof ReadableStream === 'function' ? ReadableStream : undefined,
    ['locked'],
    () => new ReadableStream()
  );
  addProtoGetters(
    typeof WritableStream === 'function' ? WritableStream : undefined,
    ['locked'],
    () => new WritableStream()
  );
  addProtoGetters(
    typeof TransformStream === 'function' ? TransformStream : undefined,
    ['readable'],
    () => new TransformStream()
  );
  if (typeof Headers === 'function') {
    add(makeVerifiedProbe(Headers.prototype.has, ['x'], () => new Headers()));
    addProtoGetters(Headers, [], () => new Headers());
  }
  if (typeof FormData === 'function') {
    add(makeVerifiedProbe(FormData.prototype.has, ['x'], () => new FormData()));
    addProtoGetters(FormData, [], () => new FormData());
  }
  addProtoGetters(
    typeof Response === 'function' ? Response : undefined,
    ['status'],
    () => new Response('x')
  );
  addProtoGetters(
    typeof Request === 'function' ? Request : undefined,
    ['method'],
    () => new Request('https://example.com')
  );
  if (typeof Intl !== 'undefined') {
    if (typeof Intl.DateTimeFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.DateTimeFormat.prototype.resolvedOptions,
          [],
          () => new Intl.DateTimeFormat('en')
        )
      );
    }
    if (typeof Intl.NumberFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.NumberFormat.prototype.resolvedOptions,
          [],
          () => new Intl.NumberFormat('en')
        )
      );
    }
    if (typeof Intl.Collator === 'function') {
      add(
        makeVerifiedProbe(
          Intl.Collator.prototype.resolvedOptions,
          [],
          () => new Intl.Collator('en')
        )
      );
    }
    if (typeof Intl.PluralRules === 'function') {
      add(
        makeVerifiedProbe(
          Intl.PluralRules.prototype.resolvedOptions,
          [],
          () => new Intl.PluralRules('en')
        )
      );
    }
    if (typeof Intl.RelativeTimeFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.RelativeTimeFormat.prototype.resolvedOptions,
          [],
          () => new Intl.RelativeTimeFormat('en')
        )
      );
    }
    if (typeof Intl.ListFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.ListFormat.prototype.resolvedOptions,
          [],
          () => new Intl.ListFormat('en')
        )
      );
    }
    if (INTL_SEGMENTER && INTL_SEGMENTER.prototype) {
      add(
        makeVerifiedProbe(
          (
            INTL_SEGMENTER.prototype as {
              resolvedOptions?: (this: unknown) => unknown;
            }
          ).resolvedOptions,
          [],
          () => new INTL_SEGMENTER('en')
        )
      );
    }
    if (typeof Intl.DisplayNames === 'function') {
      add(
        makeVerifiedProbe(
          Intl.DisplayNames.prototype.resolvedOptions,
          [],
          () => new Intl.DisplayNames('en', { type: 'region' })
        )
      );
    }
    addProtoGetters(
      typeof Intl.Locale === 'function' ? Intl.Locale : undefined,
      ['baseName'],
      () => new Intl.Locale('en')
    );
  }
  add(
    makeVerifiedProbe(ARRAY_ITERATOR_PROTO?.next, [], () =>
      [][Symbol.iterator]()
    )
  );
  add(
    makeVerifiedProbe(STRING_ITERATOR_PROTO?.next, [], () =>
      ''[Symbol.iterator]()
    )
  );
  add(
    makeVerifiedProbe(REGEXP_STRING_ITERATOR_PROTO?.next, [], () =>
      'a'.matchAll(/a/g)
    )
  );
  add(
    makeVerifiedProbe(MAP_ITERATOR_PROTO?.next, [], () => new Map().values())
  );
  add(
    makeVerifiedProbe(SET_ITERATOR_PROTO?.next, [], () => new Set().values())
  );
  return probes;
})();

const INSTANCE_BRAND_SYMBOLS: readonly symbol[] = (() => {
  const syms = new Set<symbol>();
  const sampleFactories: Array<() => object | null> = [
    () => (typeof DOMException === 'function' ? new DOMException('') : null),
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof Headers === 'function' ? new Headers() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response('x') : null),
    () =>
      typeof Request === 'function' ? new Request('https://example.com') : null,
    () => (typeof ReadableStream === 'function' ? new ReadableStream() : null),
    () => (typeof WritableStream === 'function' ? new WritableStream() : null),
    () =>
      typeof TransformStream === 'function' ? new TransformStream() : null,
    () =>
      typeof AbortController === 'function'
        ? new AbortController().signal
        : null,
    () =>
      typeof AbortController === 'function' ? new AbortController() : null,
    () => (typeof Blob === 'function' ? new Blob(['x']) : null),
    () => (typeof TextEncoder === 'function' ? new TextEncoder() : null),
    () => (typeof TextDecoder === 'function' ? new TextDecoder() : null),
  ];
  for (const factory of sampleFactories) {
    try {
      const sample = factory();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)) {
          syms.add(sym);
        }
      }
    } catch {
      // ignore unavailable built-in
    }
  }
  return [...syms];
})();

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function ownField(record: object, key: PropertyKey): unknown {
  return hasOwn(record, key)
    ? (record as Record<PropertyKey, unknown>)[key]
    : undefined;
}

function suppressRejectedPromise(value: object): void {
  try {
    const chained = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (chained && typeof chained.catch === 'function') {
      chained.catch(NOOP);
    }
  } catch {
    // not a Promise or hostile constructor
  }
}

function hasExoticBrand(value: object): boolean {
  if (BUILTIN_PROTOTYPES.has(value)) return true;
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (hasOwn(value, Symbol.toStringTag)) {
      suppressRejectedPromise(value);
      return true;
    }
    if (
      (value as Record<PropertyKey, unknown>)[Symbol.toStringTag] !== undefined
    ) {
      suppressRejectedPromise(value);
      return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      suppressRejectedPromise(value);
      return true;
    }
  } catch {
    return true;
  }
  if (NODE_UTIL_TYPES) {
    try {
      if (NODE_UTIL_TYPES.isPromise(value)) {
        suppressRejectedPromise(value);
        return true;
      }
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
        NODE_UTIL_TYPES.isMapIterator(value) ||
        NODE_UTIL_TYPES.isSetIterator(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    if (MAP_SIZE) {
      try {
        REFLECT_APPLY(MAP_SIZE, value, []);
        return true;
      } catch {
        // not Map
      }
    }
    if (SET_SIZE) {
      try {
        REFLECT_APPLY(SET_SIZE, value, []);
        return true;
      } catch {
        // not Set
      }
    }
    try {
      REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not WeakMap
    }
    try {
      REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not WeakSet
    }
    try {
      const chained = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as
        Promise<unknown> | undefined;
      if (chained && typeof chained.catch === 'function') {
        chained.catch(NOOP);
      }
      return true;
    } catch {
      // not Promise
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
        return true;
      } catch {
        // not ArrayBuffer
      }
    }
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
        return true;
      } catch {
        // not SharedArrayBuffer
      }
    }
    try {
      REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
      return true;
    } catch {
      // not boxed Symbol
    }
    if (BIGINT_VALUE_OF) {
      try {
        REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
        return true;
      } catch {
        // not boxed BigInt
      }
    }
  }
  if (INSTANCE_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of INSTANCE_BRAND_SYMBOLS) {
        if (hasOwn(value, sym)) return true;
      }
    } catch {
      return true;
    }
  }
  for (const [fn, args] of SLOT_PROBES) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) {
      suppressRejectedPromise(value);
      return false;
    }
    Reflect.ownKeys(value);
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function snapshotDenseArray(value: unknown, errorMessage: string): unknown[] {
  let isArr = false;
  let len = -1;
  try {
    isArr = Array.isArray(value);
    if (isArr) {
      len = (value as unknown[]).length;
    }
  } catch {
    throw new Error(errorMessage);
  }
  if (!isArr || !isNonNegativeSafeInt(len)) {
    throw new Error(errorMessage);
  }
  const arr = value as unknown[];
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: unknown;
    let present = false;
    let item: unknown;
    try {
      curLen = arr.length;
      present = hasOwn(arr, i);
      if (present) item = arr[i];
    } catch {
      throw new Error(errorMessage);
    }
    if (!Object.is(curLen, len) || !present) {
      throw new Error(errorMessage);
    }
    out.push(item);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new Error(errorMessage);
  }
  if (!Object.is(endLen, len)) {
    throw new Error(errorMessage);
  }
  return out;
}

function snapshotUint8Array(value: unknown, errorMessage: string): Uint8Array {
  if (!value || typeof value !== 'object') {
    throw new Error(errorMessage);
  }
  try {
    if (!ArrayBuffer.isView(value)) throw new Error(errorMessage);
    if (
      !TYPED_ARRAY_TAG ||
      REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== 'Uint8Array'
    ) {
      throw new Error(errorMessage);
    }
    if (
      typeof TYPED_ARRAY_COPY_WITHIN !== 'function' ||
      typeof TYPED_ARRAY_BUFFER !== 'function' ||
      typeof TYPED_ARRAY_BYTE_OFFSET !== 'function' ||
      typeof TYPED_ARRAY_BYTE_LENGTH !== 'function'
    ) {
      throw new Error(errorMessage);
    }
    // O(1) guard rejecting detached and shrunk OOB resizable ArrayBuffer views
    REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      value,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    new DataView(buffer, byteOffset, byteLength);
    return Uint8Array.from(new Uint8Array(buffer, byteOffset, byteLength));
  } catch {
    throw new Error(errorMessage);
  }
}

function snapshotUint32Array(
  value: unknown,
  errorMessage: string
): Uint32Array {
  if (!value || typeof value !== 'object') {
    throw new Error(errorMessage);
  }
  try {
    if (!ArrayBuffer.isView(value)) throw new Error(errorMessage);
    if (
      !TYPED_ARRAY_TAG ||
      REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== 'Uint32Array'
    ) {
      throw new Error(errorMessage);
    }
    if (
      typeof TYPED_ARRAY_COPY_WITHIN !== 'function' ||
      typeof TYPED_ARRAY_BUFFER !== 'function' ||
      typeof TYPED_ARRAY_BYTE_OFFSET !== 'function' ||
      typeof TYPED_ARRAY_BYTE_LENGTH !== 'function'
    ) {
      throw new Error(errorMessage);
    }
    REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      value,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    new DataView(buffer, byteOffset, byteLength);
    return Uint32Array.from(
      new Uint32Array(buffer, byteOffset, byteLength / 4)
    );
  } catch {
    throw new Error(errorMessage);
  }
}

function snapshotLexiconOptions(
  options: VqfLexicalIndexOptions | undefined
): VqfLexicalIndexOptions {
  if (options === undefined) return {};
  if (!isPlainRecord(options)) {
    throw new Error('Expected plain VQF lexical-index options.');
  }
  const out: VqfLexicalIndexOptions = {};
  const pageSize = ownField(options, 'pageSize');
  if (pageSize !== undefined) {
    if (typeof pageSize !== 'number' || Object.is(pageSize, -0)) {
      throw new RangeError('Invalid VQF lexicon page size.');
    }
    out.pageSize = pageSize;
  }
  const microblockTargetBytes = ownField(options, 'microblockTargetBytes');
  if (microblockTargetBytes !== undefined) {
    if (
      typeof microblockTargetBytes !== 'number' ||
      Object.is(microblockTargetBytes, -0)
    ) {
      throw new RangeError('Invalid VQF microblock target size.');
    }
    out.microblockTargetBytes = microblockTargetBytes;
  }
  const limits = ownField(options, 'limits');
  if (limits !== undefined) {
    out.limits = limits as VqfLexicalIndexLimits;
  }
  const profile = ownField(options, 'profile');
  if (profile !== undefined) {
    out.profile = profile as VqfCompressionProfile;
  }
  const phraseFactoring = ownField(options, 'phraseFactoring');
  if (phraseFactoring !== undefined) {
    if (
      typeof phraseFactoring !== 'boolean' &&
      !isPlainRecord(phraseFactoring)
    ) {
      throw new Error('Expected plain VQF phrase-factoring options.');
    }
    out.phraseFactoring = phraseFactoring as
      boolean | VqfPhraseFactoringOptions;
  }
  return out;
}

type CachedParsedIndex = {
  snapshot: Uint8Array;
  parsed: ParsedLexicalIndex;
};

const readerCache = new WeakMap<Uint8Array, CachedParsedIndex>();

function checkParsedAgainstLimits(
  snapshotLength: number,
  parsed: ParsedLexicalIndex,
  limits: IndexLimits
): void {
  if (snapshotLength > limits.maxBytes) {
    throw new RangeError('VQF input exceeds the byte buffer limit.');
  }
  if (parsed.statistics.termCount > limits.maxTerms) {
    throw new RangeError('VQF lexical index exceeds the term limit.');
  }
  if (parsed.statistics.documentPostingCount > limits.maxDocuments) {
    throw new RangeError('VQF lexical index exceeds the document limit.');
  }
  if (parsed.statistics.positionCount > limits.maxPositions) {
    throw new RangeError('VQF lexical index exceeds the position limit.');
  }
  if (parsed.statistics.phraseCount > limits.maxPhrases) {
    throw new RangeError('VQF lexical index exceeds the phrase limit.');
  }
}

function codecLimits(options: VqfLexicalIndexLimits = {}): IndexLimits {
  if (!isPlainRecord(options)) {
    throw new RangeError('Invalid VQF lexical-index limits.');
  }
  const rawMaxTerms = ownField(options, 'maxTerms');
  const rawMaxDocuments = ownField(options, 'maxDocuments');
  const rawMaxPositions = ownField(options, 'maxPositions');
  const rawMaxPhrases = ownField(options, 'maxPhrases');
  const rawMaxBytes = ownField(options, 'maxBytes');
  const maxTerms = rawMaxTerms === undefined ? 1_000_000 : rawMaxTerms;
  const maxDocuments =
    rawMaxDocuments === undefined ? 1_000_000 : rawMaxDocuments;
  const maxPositions =
    rawMaxPositions === undefined ? 16_000_000 : rawMaxPositions;
  const maxPhrases = rawMaxPhrases === undefined ? 1_000_000 : rawMaxPhrases;
  const maxBytes = rawMaxBytes === undefined ? 512 * 1024 * 1024 : rawMaxBytes;
  if (!isNonNegativeSafeInt(maxBytes)) {
    throw new RangeError('Invalid VQF byte buffer limit.');
  }
  checkBufferLimit(maxBytes);
  const limitPairs: Array<[string, unknown]> = [
    ['maxTerms', maxTerms],
    ['maxDocuments', maxDocuments],
    ['maxPositions', maxPositions],
    ['maxPhrases', maxPhrases],
  ];
  for (const [name, value] of limitPairs) {
    if (!isNonNegativeSafeInt(value) || value > 16_000_000) {
      throw new RangeError(`Invalid VQF lexical-index ${name} limit.`);
    }
  }
  return {
    maxTerms: maxTerms as number,
    maxDocuments: maxDocuments as number,
    maxPositions: maxPositions as number,
    maxBytes,
    maxPhrases: maxPhrases as number,
  };
}

function requireTargetBytes(value: number): number {
  if (!isNonNegativeSafeInt(value) || value < 1 || value > 512 * 1024 * 1024) {
    throw new RangeError('Invalid VQF microblock target size.');
  }
  return value;
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function writeLengthDelimited(writer: VqfByteWriter, bytes: Uint8Array): void {
  writer.writeUVarint(bytes.length);
  writer.writeBytes(bytes);
}

function readLengthDelimited(
  reader: VqfByteReader,
  maximum: number
): Uint8Array {
  const length = reader.readUVarintNumber(Math.min(maximum, reader.remaining));
  return reader.readBytes(length);
}

function canonicalDocuments(
  documents: VqfLexicalDocument[]
): VqfLexicalDocument[] {
  const rawDocs = snapshotDenseArray(
    documents,
    'Expected VQF posting documents.'
  );
  const sorted: VqfLexicalDocument[] = [];
  for (const document of rawDocs) {
    if (!isPlainRecord(document)) {
      throw new Error('Expected VQF posting document.');
    }
    const blockId = ownField(document, 'blockId');
    if (!isNonNegativeSafeInt(blockId)) {
      throw new RangeError('Invalid VQF posting block id.');
    }
    const rawPositions = snapshotDenseArray(
      ownField(document, 'positions'),
      'Expected VQF posting positions.'
    );
    const positions: number[] = [];
    for (const position of rawPositions) {
      if (!isNonNegativeSafeInt(position)) {
        throw new RangeError('Invalid VQF posting position.');
      }
      positions.push(position);
    }
    positions.sort((a, b) => a - b);
    for (let i = 1; i < positions.length; i++) {
      if (positions[i] <= positions[i - 1]) {
        throw new Error('VQF posting positions must be strictly increasing.');
      }
    }
    sorted.push({ blockId, positions });
  }
  sorted.sort((a, b) => a.blockId - b.blockId);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].blockId === sorted[i - 1].blockId) {
      throw new Error('Duplicate VQF posting block id.');
    }
  }
  return sorted;
}

function canonicalizeStreams(streams: VqfLexicalStream[]): VqfLexicalStream[] {
  const rawStreams = snapshotDenseArray(
    streams,
    'Expected VQF lexical streams.'
  );
  const seenIds = new Set<number>();
  const seenTerms = new Set<string>();
  const out: VqfLexicalStream[] = [];
  for (const stream of rawStreams) {
    if (!isPlainRecord(stream)) {
      throw new Error('Expected VQF lexical stream.');
    }
    const termId = ownField(stream, 'termId');
    if (!isNonNegativeSafeInt(termId) || termId < 1) {
      throw new RangeError('Invalid VQF posting term id.');
    }
    if (seenIds.has(termId)) throw new Error('Duplicate VQF posting term id.');
    seenIds.add(termId);
    const term = ownField(stream, 'term');
    if (typeof term !== 'string') {
      throw new Error('Expected VQF lexicon term.');
    }
    if (seenTerms.has(term)) {
      throw new Error('Duplicate VQF lexicon term.');
    }
    seenTerms.add(term);
    out.push({
      termId,
      term,
      documents: canonicalDocuments(
        ownField(stream, 'documents') as VqfLexicalDocument[]
      ),
    });
  }
  return out;
}

function writePostingList(
  writer: VqfByteWriter,
  documents: VqfLexicalDocument[]
): void {
  writer.writeUVarint(documents.length);
  let previousBlock = -1;
  for (const document of documents) {
    if (previousBlock < 0) {
      if (document.blockId === Number.MAX_SAFE_INTEGER) {
        throw new RangeError('VQF posting block id overflows.');
      }
      writer.writeUVarint(document.blockId + 1);
    } else writer.writeUVarint(document.blockId - previousBlock);
    writer.writeUVarint(document.positions.length);
    let previousPosition = -1;
    for (const position of document.positions) {
      if (previousPosition < 0) {
        if (position === Number.MAX_SAFE_INTEGER) {
          throw new RangeError('VQF posting position overflows.');
        }
        writer.writeUVarint(position + 1);
      } else writer.writeUVarint(position - previousPosition);
      previousPosition = position;
    }
    previousBlock = document.blockId;
  }
}

function readPostingList(
  reader: VqfByteReader,
  limits: IndexLimits,
  remainingDocuments: number,
  remainingPositions: number
): VqfLexicalDocument[] {
  const documentFrequency = reader.readUVarintNumber(
    Math.min(limits.maxDocuments, remainingDocuments)
  );
  const documents: VqfLexicalDocument[] = [];
  let previousBlock = -1;
  let positionCount = 0;
  for (let i = 0; i < documentFrequency; i++) {
    const delta = reader.readUVarintNumber();
    if (delta < 1) throw new Error('Invalid VQF posting document delta.');
    let blockId: number;
    if (previousBlock < 0) blockId = delta - 1;
    else {
      if (previousBlock > Number.MAX_SAFE_INTEGER - delta) {
        throw new RangeError('VQF posting block id overflows.');
      }
      blockId = previousBlock + delta;
    }
    if (previousBlock >= 0 && blockId <= previousBlock) {
      throw new Error('VQF posting documents are not strictly increasing.');
    }
    const termFrequency = reader.readUVarintNumber(
      remainingPositions - positionCount
    );
    const positions: number[] = [];
    let previousPosition = -1;
    for (let j = 0; j < termFrequency; j++) {
      const positionDelta = reader.readUVarintNumber();
      if (positionDelta < 1) {
        throw new Error('Invalid VQF posting position delta.');
      }
      let position: number;
      if (previousPosition < 0) position = positionDelta - 1;
      else {
        if (previousPosition > Number.MAX_SAFE_INTEGER - positionDelta) {
          throw new RangeError('VQF posting position overflows.');
        }
        position = previousPosition + positionDelta;
      }
      if (previousPosition >= 0 && position <= previousPosition) {
        throw new Error('VQF posting positions are not strictly increasing.');
      }
      positions.push(position);
      previousPosition = position;
    }
    documents.push({ blockId, positions });
    previousBlock = blockId;
    positionCount += positions.length;
  }
  return documents;
}

function microblockDigest(bytes: Uint8Array): Uint8Array {
  return digestBytes(digestDomain('vqf-microblock', bytes));
}

function sortedTerms(streams: VqfLexicalStream[]): VqfLexicalStream[] {
  return [...streams].sort((left, right) =>
    compareBytes(
      encodeString(left.term, 512 * 1024 * 1024),
      encodeString(right.term, 512 * 1024 * 1024)
    )
  );
}

function literalDocuments(
  stream: VqfLexicalStream,
  literals: Map<number, VqfLexicalDocument[]> | undefined
): VqfLexicalDocument[] {
  if (!literals) return stream.documents;
  return literals.get(stream.termId) ?? [];
}

function writePhraseSection(
  writer: VqfByteWriter,
  ordered: VqfLexicalStream[],
  factored: VqfFactoredPhrases,
  limits: IndexLimits
): number {
  if (factored.phrases.length > limits.maxPhrases) {
    throw new RangeError('VQF lexical index exceeds the phrase limit.');
  }
  const parameters = factored.parameters;
  writer.writeUVarint(parameters.minPhraseLength);
  writer.writeUVarint(parameters.maxPhraseLength);
  writer.writeUVarint(parameters.minPhraseFrequency);
  writer.writeUVarint(parameters.maxPhraseFanoutPerTerm);
  writer.writeUVarint(parameters.minPhraseGainBytes);
  writer.writeByte(parameters.exactGain ? 1 : 0);
  writer.writeUVarint(factored.phrases.length);
  const phraseWriter = new VqfByteWriter(limits.maxBytes);
  const directory: Array<{
    termOrdinals: number[];
    offset: number;
    length: number;
    documentFrequency: number;
  }> = [];
  for (const phrase of factored.phrases) {
    const start = phraseWriter.length;
    writePostingList(phraseWriter, phrase.documents);
    directory.push({
      termOrdinals: phrase.termOrdinals,
      offset: start,
      length: phraseWriter.length - start,
      documentFrequency: phrase.documents.length,
    });
  }
  const phraseStream = phraseWriter.finish();
  for (const entry of directory) {
    writer.writeUVarint(entry.termOrdinals.length);
    for (const ordinal of entry.termOrdinals) writer.writeUVarint(ordinal);
    writer.writeUVarint(entry.offset);
    writer.writeUVarint(entry.length);
    writer.writeUVarint(entry.documentFrequency);
  }
  writeLengthDelimited(writer, phraseStream);
  for (const stream of ordered) {
    const references = factored.references.get(stream.termId) ?? [];
    writer.writeUVarint(references.length);
    for (const reference of references) {
      writer.writeUVarint(reference.phraseIndex);
      writer.writeUVarint(reference.offsets.length);
      for (const offset of reference.offsets) writer.writeUVarint(offset);
    }
  }
  return phraseStream.length;
}

function serializeLexicalIndex(
  canonical: VqfLexicalStream[],
  options: VqfLexicalIndexOptions,
  limits: IndexLimits,
  factored: VqfFactoredPhrases | undefined,
  profile: VqfCompressionProfile,
  phraseBytesSaved: number
): VqfEncodedLexicalIndex {
  const pageSize = options.pageSize ?? DEFAULT_VQF_LEXICON_PAGE_SIZE;
  const microblockTargetBytes = requireTargetBytes(
    options.microblockTargetBytes ?? DEFAULT_VQF_MICROBLOCK_TARGET_BYTES
  );
  let documentPostingCount = 0;
  let positionCount = 0;
  for (const stream of canonical) {
    documentPostingCount += stream.documents.length;
    if (documentPostingCount > limits.maxDocuments) {
      throw new RangeError('VQF lexical index exceeds the document limit.');
    }
    for (const document of stream.documents) {
      positionCount += document.positions.length;
      if (positionCount > limits.maxPositions) {
        throw new RangeError('VQF lexical index exceeds the position limit.');
      }
    }
  }
  const ordered = sortedTerms(canonical);
  const lexicon = encodeLexiconPages(
    ordered.map((stream) => stream.term),
    { pageSize, maxBytes: limits.maxBytes }
  );
  const literals = factored
    ? new Map(
        factored.literals.map((stream) => [stream.termId, stream.documents])
      )
    : undefined;
  const postingWriter = new VqfByteWriter(limits.maxBytes);
  const directory: DirectoryEntry[] = [];
  for (const stream of ordered) {
    const start = postingWriter.length;
    writePostingList(postingWriter, literalDocuments(stream, literals));
    directory.push({
      termId: stream.termId,
      term: stream.term,
      offset: start,
      length: postingWriter.length - start,
      documentFrequency: stream.documents.length,
    });
  }
  const postingStream = postingWriter.finish();
  const microblocks: MicroblockEntry[] = [];
  let blockStart = 0;
  let blockOffset = 0;
  for (let i = 0; i <= directory.length; i++) {
    const atEnd = i === directory.length;
    const nextLength = atEnd ? 0 : directory[i].length;
    const currentLength = atEnd
      ? 0
      : directory[i].offset + directory[i].length - blockOffset;
    const shouldFlush =
      i > blockStart && (atEnd || currentLength > microblockTargetBytes);
    if (shouldFlush) {
      const last = i - 1;
      const offset = blockOffset;
      const length = directory[last].offset + directory[last].length - offset;
      const slice = postingStream.subarray(offset, offset + length);
      microblocks.push({
        firstOrdinal: blockStart,
        lastOrdinal: last,
        offset,
        length,
        digest: microblockDigest(slice),
      });
      blockStart = i;
      blockOffset = atEnd ? offset + length : directory[i].offset;
    }
    if (!atEnd && nextLength > microblockTargetBytes && i === blockStart) {
      const slice = postingStream.subarray(
        directory[i].offset,
        directory[i].offset + directory[i].length
      );
      microblocks.push({
        firstOrdinal: i,
        lastOrdinal: i,
        offset: directory[i].offset,
        length: directory[i].length,
        digest: microblockDigest(slice),
      });
      blockStart = i + 1;
      blockOffset = directory[i].offset + directory[i].length;
    }
  }
  const writer = new VqfByteWriter(limits.maxBytes);
  writer.writeByte(LEXICAL_INDEX_CODEC_VERSION);
  writer.writeByte(factored ? VQF_LEXICAL_PHRASE_FLAG : 0);
  writer.writeUVarint(lexicon.pageSize);
  writer.writeUVarint(microblockTargetBytes);
  writer.writeUVarint(canonical.length);
  writer.writeUVarint(lexicon.directory.length);
  for (const entry of lexicon.directory) {
    writeLengthDelimited(writer, entry.firstTermBytes);
    writer.writeUVarint(entry.offset);
    writer.writeUVarint(entry.length);
  }
  writeLengthDelimited(writer, lexicon.pages);
  for (const stream of canonical) writer.writeUVarint(stream.termId);
  for (const entry of directory) {
    writer.writeUVarint(entry.termId);
    writer.writeUVarint(entry.offset);
    writer.writeUVarint(entry.length);
    writer.writeUVarint(entry.documentFrequency);
  }
  writer.writeUVarint(microblocks.length);
  for (const block of microblocks) {
    writer.writeUVarint(block.firstOrdinal);
    writer.writeUVarint(block.lastOrdinal);
    writer.writeUVarint(block.offset);
    writer.writeUVarint(block.length);
    writer.writeBytes(block.digest);
  }
  writeLengthDelimited(writer, postingStream);
  const phraseStreamBytes = factored
    ? writePhraseSection(writer, ordered, factored, limits)
    : 0;
  const bytes = writer.finish();
  const v4PostingsBytes = measureLegacyLexicalPostingsBytes(canonical);
  const v4LexiconBytes = measureLegacyLexiconJsonBytes(
    canonical,
    limits.maxBytes
  );
  return {
    bytes,
    streams: canonical,
    statistics: {
      termCount: canonical.length,
      documentPostingCount,
      positionCount,
      pageCount: lexicon.directory.length,
      pageSize: lexicon.pageSize,
      microblockCount: microblocks.length,
      microblockTargetBytes,
      lexiconBytes: lexicon.pages.length,
      postingStreamBytes: postingStream.length,
      physicalBytes: bytes.length,
      v4PostingsBytes,
      v4LexiconBytes,
      profile,
      phraseCount: factored ? factored.phrases.length : 0,
      phraseStreamBytes,
      phraseBytesSaved,
    },
  };
}

function measureLegacyLexicalPostingsBytes(
  streams: VqfLexicalStream[]
): number {
  let u32Count = 0;
  for (const stream of streams) {
    const termId = stream.termId;
    if (!Number.isSafeInteger(termId) || termId < 1 || termId > 0xffffffff) {
      throw new RangeError('Invalid V4 posting term id.');
    }
    u32Count += 2;
    for (const document of stream.documents) {
      const encodedBid = document.blockId + 1;
      if (
        !Number.isSafeInteger(encodedBid) ||
        encodedBid < 1 ||
        encodedBid > 0xffffffff
      ) {
        throw new RangeError('Invalid V4 posting block id.');
      }
      const positions = document.positions;
      u32Count += 2 + positions.length;
      for (let i = 0; i < positions.length; i++) {
        const position = positions[i];
        if (
          !Number.isSafeInteger(position) ||
          position < 0 ||
          position >= 0xffffffff
        ) {
          throw new RangeError('Invalid V4 posting position.');
        }
      }
    }
  }
  return u32Count * 4;
}

function jsonStringUtf8ByteLength(value: string): number {
  // Opening and closing double quotes.
  let length = 2;
  for (let i = 0; i < value.length; i++) {
    const cp = value.charCodeAt(i);
    if (cp < 0x80) {
      if (
        cp === 0x22 ||
        cp === 0x5c ||
        cp === 0x08 ||
        cp === 0x09 ||
        cp === 0x0a ||
        cp === 0x0c ||
        cp === 0x0d
      ) {
        length += 2;
      } else if (cp < 0x20) {
        length += 6;
      } else {
        length += 1;
      }
    } else if (cp < 0x800) {
      length += 2;
    } else if (cp >= 0xd800 && cp <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
        length += 4;
      } else {
        length += 6;
      }
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      length += 6;
    } else {
      length += 3;
    }
  }
  return length;
}

function decimalDigits(value: number): number {
  if (value < 10) return 1;
  if (value < 100) return 2;
  if (value < 1000) return 3;
  if (value < 10000) return 4;
  if (value < 100000) return 5;
  if (value < 1000000) return 6;
  return String(value).length;
}

function measureLegacyLexiconJsonBytes(
  streams: VqfLexicalStream[],
  maxBytes: number
): number {
  // Matches encodeString(JSON.stringify(streams.map((s) => [s.term, s.termId])), maxBytes).length
  let length = 2; // outer "[]"
  if (streams.length > 0) length += streams.length - 1; // commas between entries
  if (length > maxBytes) {
    throw new RangeError('VQF strings exceed the byte limit.');
  }
  for (const stream of streams) {
    // "[", term JSON, ",", termId digits, "]"
    length +=
      3 + jsonStringUtf8ByteLength(stream.term) + decimalDigits(stream.termId);
    if (length > maxBytes) {
      throw new RangeError('VQF strings exceed the byte limit.');
    }
  }
  return length;
}

function encodeBody(
  streams: VqfLexicalStream[],
  options: VqfLexicalIndexOptions,
  limits: IndexLimits
): VqfEncodedLexicalIndex {
  const rawStreams = snapshotDenseArray(
    streams,
    'Expected VQF lexical streams.'
  );
  if (rawStreams.length > limits.maxTerms) {
    throw new RangeError('VQF lexical index exceeds the term limit.');
  }
  const canonical = canonicalizeStreams(rawStreams as VqfLexicalStream[]);
  const resolved = resolveVqfPhraseOptions(options);
  const unfactored = serializeLexicalIndex(
    canonical,
    options,
    limits,
    undefined,
    resolved.profile,
    0
  );
  if (!resolved.enabled) return unfactored;
  const ordered = sortedTerms(canonical);
  const termOrdinals = new Map(
    ordered.map((stream, ordinal) => [stream.termId, ordinal])
  );
  const factored = factorLexicalPhrases(
    canonical,
    resolved.parameters,
    termOrdinals
  );
  if (!factored.used) return unfactored;
  const encoded = serializeLexicalIndex(
    canonical,
    options,
    limits,
    factored,
    resolved.profile,
    0
  );
  if (encoded.bytes.length >= unfactored.bytes.length) return unfactored;
  encoded.statistics.phraseBytesSaved =
    unfactored.bytes.length - encoded.bytes.length;
  return encoded;
}

export function encodeVqfLexicalIndex(
  streams: VqfLexicalStream[],
  options: VqfLexicalIndexOptions = {}
): VqfEncodedLexicalIndex {
  const safeOptions = snapshotLexiconOptions(options);
  return encodeBody(streams, safeOptions, codecLimits(safeOptions.limits));
}

function snapshotLegacyLexicon(
  lexicon: Map<string, number> | Iterable<readonly [string, number]>
): { entries: Array<[string, number]>; idToTerm: Map<number, string> } {
  if (lexicon === null || typeof lexicon !== 'object') {
    throw new Error('Expected VQF legacy lexicon.');
  }
  let rawPairs: Iterable<unknown>;
  let isNativeMap = false;
  if (MAP_SIZE) {
    try {
      REFLECT_APPLY(MAP_SIZE, lexicon, []);
      isNativeMap = true;
    } catch {
      isNativeMap = false;
    }
  }
  if (isNativeMap) {
    rawPairs = REFLECT_APPLY(MAP_ENTRIES, lexicon, []) as Iterable<unknown>;
  } else {
    rawPairs = lexicon as Iterable<unknown>;
  }
  const entries: Array<[string, number]> = [];
  const seenTerms = new Set<string>();
  const idToTerm = new Map<number, string>();
  const rawList: unknown[] = [];
  let isLexArray = false;
  if (!isNativeMap) {
    try {
      isLexArray = Array.isArray(lexicon);
    } catch {
      throw new Error('Expected VQF legacy lexicon.');
    }
  }
  if (isLexArray) {
    const snappedLex = snapshotDenseArray(
      lexicon,
      'Expected VQF legacy lexicon.'
    );
    for (const pair of snappedLex) {
      rawList.push(pair);
    }
  } else {
    try {
      for (const pair of rawPairs) {
        rawList.push(pair);
      }
    } catch {
      throw new Error('Expected VQF legacy lexicon.');
    }
  }
  for (const pair of rawList) {
    const snapped = snapshotDenseArray(pair, 'Expected VQF lexicon entry.');
    if (snapped.length < 2) {
      throw new Error('Expected VQF lexicon entry.');
    }
    const term = snapped[0];
    const termId = snapped[1];
    if (typeof term !== 'string') {
      throw new Error('Expected VQF lexicon term.');
    }
    if (!isNonNegativeSafeInt(termId) || termId < 1) {
      throw new RangeError('Invalid VQF posting term id.');
    }
    if (seenTerms.has(term)) {
      throw new Error('Duplicate VQF lexicon term.');
    }
    if (idToTerm.has(termId)) {
      throw new Error('Duplicate VQF posting term id.');
    }
    seenTerms.add(term);
    idToTerm.set(termId, term);
    entries.push([term, termId]);
  }
  return { entries, idToTerm };
}

export function encodeVqfLexicalIndexFromLegacy(
  lexicon: Map<string, number> | Iterable<readonly [string, number]>,
  postings: Uint32Array,
  options: VqfLexicalIndexOptions & { offsetBlockIds?: boolean } = {}
): VqfEncodedLexicalIndex {
  const safeOptions = snapshotLexiconOptions(options);
  const rawOffsetBlockIds = ownField(options, 'offsetBlockIds');
  if (
    rawOffsetBlockIds !== undefined &&
    typeof rawOffsetBlockIds !== 'boolean'
  ) {
    throw new Error('Expected boolean offsetBlockIds option.');
  }
  const snappedPostings = snapshotUint32Array(
    postings,
    'Expected V4 lexical postings Uint32Array.'
  );
  const { entries, idToTerm } = snapshotLegacyLexicon(lexicon);
  const reader = createLegacyLexicalPostingsReader(snappedPostings, {
    offsetBlockIds: rawOffsetBlockIds,
  });
  const seen = new Set<number>();
  const streams: VqfLexicalStream[] = [];
  for (const termId of reader.termIds()) {
    const term = idToTerm.get(termId);
    if (term === undefined) {
      throw new Error('V4 posting term is missing from the lexicon.');
    }
    seen.add(termId);
    streams.push({
      termId,
      term,
      documents: [...reader.read(termId)].map((posting) => ({
        blockId: posting.blockId,
        positions: posting.positions,
      })),
    });
  }
  for (const [term, termId] of entries) {
    if (seen.has(termId)) continue;
    streams.push({ termId, term, documents: [] });
  }
  return encodeVqfLexicalIndex(streams, safeOptions);
}

function parseLexicalIndex(
  bytes: Uint8Array,
  limits: IndexLimits
): ParsedLexicalIndex {
  const reader = new VqfByteReader(bytes, limits.maxBytes);
  if (reader.readByte() !== LEXICAL_INDEX_CODEC_VERSION) {
    throw new Error('Unsupported VQF lexical-index codec version.');
  }
  const flags = reader.readByte();
  if ((flags & ~VQF_LEXICAL_PHRASE_FLAG) !== 0) {
    throw new Error('Unsupported VQF lexical-index codec flags.');
  }
  const usePhrases = (flags & VQF_LEXICAL_PHRASE_FLAG) !== 0;
  const pageSize = requirePageSize(reader.readUVarintNumber(4096));
  const microblockTargetBytes = requireTargetBytes(
    reader.readUVarintNumber(512 * 1024 * 1024)
  );
  const termCount = reader.readUVarintNumber(limits.maxTerms);
  const pageCount = reader.readUVarintNumber(
    termCount === 0 ? 0 : Math.ceil(termCount / Math.max(pageSize, 1))
  );
  if (termCount > 0 && pageCount !== Math.ceil(termCount / pageSize)) {
    throw new Error('VQF lexicon page count does not match the term count.');
  }
  if (termCount === 0 && pageCount !== 0) {
    throw new Error('Empty VQF lexicon cannot contain pages.');
  }
  const directoryEntries = [];
  for (let i = 0; i < pageCount; i++) {
    const firstTermBytes = readLengthDelimited(reader, limits.maxBytes);
    const offset = reader.readUVarintNumber(limits.maxBytes);
    const length = reader.readUVarintNumber(limits.maxBytes);
    directoryEntries.push({
      firstTerm: decodeString(firstTermBytes),
      firstTermBytes,
      offset,
      length,
    });
  }
  const pages = readLengthDelimited(reader, limits.maxBytes);
  let expectedOffset = 0;
  const terms: string[] = [];
  for (let i = 0; i < directoryEntries.length; i++) {
    const entry = directoryEntries[i];
    if (entry.offset !== expectedOffset) {
      throw new Error('VQF lexicon page directory is not contiguous.');
    }
    if (entry.offset + entry.length > pages.length) {
      throw new RangeError('VQF lexicon page exceeds the encoded pages.');
    }
    const page = decodeFrontCodedPage(
      pages.subarray(entry.offset, entry.offset + entry.length),
      { pageSize, maxBytes: limits.maxBytes }
    );
    const remaining = termCount - terms.length;
    const expectedLength = Math.min(pageSize, remaining);
    if (page.length !== expectedLength) {
      throw new Error('VQF lexicon page has the wrong term count.');
    }
    if (page[0] !== entry.firstTerm) {
      throw new Error('VQF lexicon page leader does not match its directory.');
    }
    if (
      i > 0 &&
      compareBytes(
        directoryEntries[i - 1].firstTermBytes,
        entry.firstTermBytes
      ) >= 0
    ) {
      throw new Error('VQF lexicon page leaders are not strictly sorted.');
    }
    terms.push(...page);
    expectedOffset += entry.length;
  }
  if (expectedOffset !== pages.length) {
    throw new Error('VQF lexicon pages have trailing bytes.');
  }
  if (terms.length !== termCount) {
    throw new Error('VQF lexicon term count mismatch.');
  }
  const streamOrder: number[] = [];
  const seenStream = new Set<number>();
  for (let i = 0; i < termCount; i++) {
    const termId = reader.readUVarintNumber();
    if (termId < 1) throw new RangeError('Invalid VQF posting term id.');
    if (seenStream.has(termId))
      throw new Error('Duplicate VQF posting term id.');
    seenStream.add(termId);
    streamOrder.push(termId);
  }
  const directory: DirectoryEntry[] = [];
  let documentPostingCount = 0;
  let positionCount = 0;
  for (let i = 0; i < termCount; i++) {
    const termId = reader.readUVarintNumber();
    const offset = reader.readUVarintNumber(limits.maxBytes);
    const length = reader.readUVarintNumber(limits.maxBytes);
    const documentFrequency = reader.readUVarintNumber(limits.maxDocuments);
    directory.push({
      termId,
      term: terms[i],
      offset,
      length,
      documentFrequency,
    });
  }
  const microblockCount = reader.readUVarintNumber(termCount);
  const microblocks: MicroblockEntry[] = [];
  for (let i = 0; i < microblockCount; i++) {
    const firstOrdinal = reader.readUVarintNumber(
      termCount === 0 ? 0 : termCount - 1
    );
    const lastOrdinal = reader.readUVarintNumber(
      termCount === 0 ? 0 : termCount - 1
    );
    const offset = reader.readUVarintNumber(limits.maxBytes);
    const length = reader.readUVarintNumber(limits.maxBytes);
    const digest = reader.readBytes(32);
    microblocks.push({ firstOrdinal, lastOrdinal, offset, length, digest });
  }
  const postingStream = readLengthDelimited(reader, limits.maxBytes);
  let phraseParameters: VqfResolvedPhraseParameters | undefined;
  const phrases: VqfSelectedPhrase[] = [];
  let phraseStream: Uint8Array = new Uint8Array(0);
  const phraseDirectory: ParsedLexicalIndex['phraseDirectory'] = [];
  const termReferences = new Map<number, VqfPhraseReference[]>();
  if (usePhrases) {
    const minPhraseLength = reader.readUVarintNumber(64);
    const maxPhraseLength = reader.readUVarintNumber(64);
    const minPhraseFrequency = reader.readUVarintNumber(16_000_000);
    const maxPhraseFanoutPerTerm = reader.readUVarintNumber(64);
    const minPhraseGainBytes = reader.readUVarintNumber(16_000_000);
    const exactGainByte = reader.readByte();
    if (exactGainByte !== 0) {
      throw new Error('Unsupported VQF phrase exact-gain flag.');
    }
    phraseParameters = {
      minPhraseLength,
      maxPhraseLength,
      minPhraseFrequency,
      maxPhraseFanoutPerTerm,
      minPhraseGainBytes,
      exactGain: false,
    };
    if (phraseParameters.minPhraseLength > phraseParameters.maxPhraseLength) {
      throw new RangeError('VQF phrase min length exceeds max length.');
    }
    const phraseCount = reader.readUVarintNumber(limits.maxPhrases);
    if (phraseCount < 1) {
      throw new Error('VQF phrase flag requires at least one phrase.');
    }
    for (let i = 0; i < phraseCount; i++) {
      const length = reader.readUVarintNumber(phraseParameters.maxPhraseLength);
      if (length < phraseParameters.minPhraseLength) {
        throw new Error('VQF phrase is shorter than the encoded minimum.');
      }
      const termOrdinals: number[] = [];
      for (let j = 0; j < length; j++) {
        termOrdinals.push(
          reader.readUVarintNumber(termCount === 0 ? 0 : termCount - 1)
        );
      }
      const offset = reader.readUVarintNumber(limits.maxBytes);
      const phraseLength = reader.readUVarintNumber(limits.maxBytes);
      const documentFrequency = reader.readUVarintNumber(limits.maxDocuments);
      phraseDirectory.push({
        termOrdinals,
        offset,
        length: phraseLength,
        documentFrequency,
      });
    }
    phraseStream = readLengthDelimited(reader, limits.maxBytes);
    let expectedPhraseOffset = 0;
    for (const entry of phraseDirectory) {
      if (entry.offset !== expectedPhraseOffset) {
        throw new Error('VQF phrase lists are not contiguous.');
      }
      if (entry.offset + entry.length > phraseStream.length) {
        throw new RangeError('VQF phrase list exceeds the phrase stream.');
      }
      const listReader = new VqfByteReader(
        phraseStream.subarray(entry.offset, entry.offset + entry.length),
        limits.maxBytes
      );
      const documents = readPostingList(
        listReader,
        limits,
        limits.maxDocuments,
        limits.maxPositions
      );
      listReader.assertFinished();
      if (documents.length !== entry.documentFrequency) {
        throw new Error('VQF phrase document frequency mismatch.');
      }
      phrases.push({
        termIds: entry.termOrdinals.map((ordinal) => {
          const stream = directory[ordinal];
          if (!stream) throw new RangeError('Invalid VQF phrase term ordinal.');
          return stream.termId;
        }),
        termOrdinals: entry.termOrdinals,
        documents,
      });
      expectedPhraseOffset += entry.length;
    }
    if (expectedPhraseOffset !== phraseStream.length) {
      throw new Error('VQF phrase stream has unused bytes.');
    }
    for (const entry of directory) {
      const count = reader.readUVarintNumber(
        phraseParameters.maxPhraseFanoutPerTerm
      );
      const references: VqfPhraseReference[] = [];
      let previousPhrase = -1;
      for (let i = 0; i < count; i++) {
        const phraseIndex = reader.readUVarintNumber(
          phrases.length === 0 ? 0 : phrases.length - 1
        );
        if (phraseIndex <= previousPhrase) {
          throw new Error('VQF phrase references are not strictly increasing.');
        }
        const offsetCount = reader.readUVarintNumber(
          phrases[phraseIndex].termIds.length
        );
        if (offsetCount < 1)
          throw new Error('VQF phrase reference has no offsets.');
        const offsets: number[] = [];
        for (let j = 0; j < offsetCount; j++) {
          const offset = reader.readUVarintNumber(
            phrases[phraseIndex].termIds.length === 0
              ? 0
              : phrases[phraseIndex].termIds.length - 1
          );
          if (j > 0 && offset <= offsets[j - 1]) {
            throw new Error('VQF phrase offsets are not strictly increasing.');
          }
          if (phrases[phraseIndex].termIds[offset] !== entry.termId) {
            throw new Error(
              'VQF phrase offset does not contain the referencing term.'
            );
          }
          offsets.push(offset);
        }
        references.push({ phraseIndex, offsets });
        previousPhrase = phraseIndex;
      }
      termReferences.set(entry.termId, references);
    }
  }
  reader.assertFinished();
  if (termCount === 0) {
    if (microblocks.length !== 0 || postingStream.length !== 0) {
      throw new Error('Empty VQF lexical index has leftover postings.');
    }
  } else if (microblocks.length === 0) {
    throw new Error('VQF lexical index is missing its microblock directory.');
  }
  let nextOrdinal = 0;
  let nextOffset = 0;
  for (const block of microblocks) {
    if (
      block.firstOrdinal !== nextOrdinal ||
      block.lastOrdinal < block.firstOrdinal
    ) {
      throw new Error('VQF microblock ordinal range is not contiguous.');
    }
    if (block.offset !== nextOffset) {
      throw new Error('VQF microblock physical range is not contiguous.');
    }
    if (block.offset + block.length > postingStream.length) {
      throw new RangeError('VQF microblock exceeds the posting stream.');
    }
    const slice = postingStream.subarray(
      block.offset,
      block.offset + block.length
    );
    if (!equalBytes(block.digest, microblockDigest(slice))) {
      throw new Error('VQF microblock digest mismatch.');
    }
    nextOrdinal = block.lastOrdinal + 1;
    nextOffset = block.offset + block.length;
  }
  if (
    termCount > 0 &&
    (nextOrdinal !== termCount || nextOffset !== postingStream.length)
  ) {
    throw new Error('VQF microblocks do not cover the posting stream.');
  }
  const streamsById = new Map<number, VqfLexicalStream>();
  let expectedPostingOffset = 0;
  for (let i = 0; i < directory.length; i++) {
    const entry = directory[i];
    if (!seenStream.has(entry.termId)) {
      throw new Error(
        'VQF posting directory term is missing from stream order.'
      );
    }
    if (entry.offset !== expectedPostingOffset) {
      throw new Error('VQF posting lists are not contiguous.');
    }
    if (entry.offset + entry.length > postingStream.length) {
      throw new RangeError('VQF posting list exceeds the posting stream.');
    }
    const block = microblocks.find(
      (entryBlock) =>
        i >= entryBlock.firstOrdinal && i <= entryBlock.lastOrdinal
    );
    if (
      !block ||
      entry.offset < block.offset ||
      entry.offset + entry.length > block.offset + block.length
    ) {
      throw new Error('VQF posting list crosses a microblock boundary.');
    }
    const listReader = new VqfByteReader(
      postingStream.subarray(entry.offset, entry.offset + entry.length),
      limits.maxBytes
    );
    const documents = readPostingList(
      listReader,
      limits,
      limits.maxDocuments - documentPostingCount,
      limits.maxPositions - positionCount
    );
    listReader.assertFinished();
    if (!usePhrases && documents.length !== entry.documentFrequency) {
      throw new Error('VQF posting document frequency mismatch.');
    }
    streamsById.set(entry.termId, {
      termId: entry.termId,
      term: entry.term,
      documents,
    });
    expectedPostingOffset += entry.length;
  }
  if (expectedPostingOffset !== postingStream.length) {
    throw new Error('VQF posting stream has unused bytes.');
  }
  if (streamsById.size !== termCount) {
    throw new Error('VQF posting directory has duplicate term ids.');
  }
  const streams = streamOrder.map((termId) => {
    const stream = streamsById.get(termId);
    if (!stream)
      throw new Error('VQF stream order references an unknown term.');
    if (!usePhrases) return stream;
    const reconstructed = mergePhrasePositions(
      stream.documents,
      phrases,
      termReferences.get(termId) ?? []
    );
    if (
      reconstructed.length !==
      directory.find((entry) => entry.termId === termId)?.documentFrequency
    ) {
      throw new Error('VQF posting document frequency mismatch.');
    }
    return {
      termId: stream.termId,
      term: stream.term,
      documents: reconstructed,
    };
  });
  documentPostingCount = 0;
  positionCount = 0;
  for (const stream of streams) {
    documentPostingCount += stream.documents.length;
    for (const document of stream.documents) {
      positionCount += document.positions.length;
    }
  }
  const lexicon: VqfEncodedLexiconPages = {
    pageSize,
    termCount,
    directory: directoryEntries,
    pages,
  };
  const v4PostingsBytes = measureLegacyLexicalPostingsBytes(streams);
  const v4LexiconBytes = measureLegacyLexiconJsonBytes(
    streams,
    limits.maxBytes
  );
  return {
    pageSize,
    microblockTargetBytes,
    lexicon,
    streamOrder,
    directory,
    microblocks,
    postingStream,
    streams,
    statistics: {
      termCount,
      documentPostingCount,
      positionCount,
      pageCount: directoryEntries.length,
      pageSize,
      microblockCount: microblocks.length,
      microblockTargetBytes,
      lexiconBytes: pages.length,
      postingStreamBytes: postingStream.length,
      physicalBytes: bytes.length,
      v4PostingsBytes,
      v4LexiconBytes,
      profile: 'fast',
      phraseCount: phrases.length,
      phraseStreamBytes: phraseStream.length,
      phraseBytesSaved: 0,
    },
    phraseParameters,
    phrases,
    phraseStream,
    phraseDirectory,
    termReferences,
  };
}

export function decodeVqfLexicalIndex(
  bytes: Uint8Array,
  options: VqfLexicalIndexOptions = {}
): {
  streams: VqfLexicalStream[];
  statistics: VqfLexicalIndexStatistics;
  lexicon: VqfEncodedLexiconPages;
} {
  const safeOptions = snapshotLexiconOptions(options);
  const limits = codecLimits(safeOptions.limits);
  const snapshot = snapshotUint8Array(
    bytes,
    'Expected VQF lexical-index bytes.'
  );
  const parsed = parseLexicalIndex(snapshot, limits);
  const canonical = encodeBody(
    parsed.streams,
    {
      pageSize: parsed.pageSize,
      microblockTargetBytes: parsed.microblockTargetBytes,
      limits,
      phraseFactoring: parsed.phraseParameters ?? false,
    },
    limits
  );
  if (!equalBytes(canonical.bytes, snapshot)) {
    throw new Error('Non-canonical VQF lexical-index body.');
  }
  return {
    streams: parsed.streams,
    statistics: canonical.statistics,
    lexicon: parsed.lexicon,
  };
}

export function lookupVqfLexicalTerm(
  bytes: Uint8Array,
  term: string,
  options: VqfLexicalIndexOptions = {}
): { termId: number; ordinal: number } | undefined {
  if (typeof term !== 'string') {
    throw new Error('Expected VQF lexicon term.');
  }
  const safeOptions = snapshotLexiconOptions(options);
  const limits = codecLimits(safeOptions.limits);
  const decoded = decodeVqfLexicalIndex(bytes, safeOptions);
  const ordinal = lookupLexiconTerm(decoded.lexicon, term, {
    maxBytes: limits.maxBytes,
  });
  if (ordinal === undefined) return undefined;
  const stream = decoded.streams.find((entry) => entry.term === term);
  if (!stream) return undefined;
  return { termId: stream.termId, ordinal };
}

class VqfLexicalPostingsReader implements LexicalPostingsReader {
  private readonly terms = new Map<
    number,
    {
      order: number;
      ordinal: number;
      offset: number;
      length: number;
      documentFrequency: number;
    }
  >();
  private readonly streamOrder: number[];
  private readonly postingStream: Uint8Array;
  private readonly microblocks: MicroblockEntry[];
  private readonly phrases: VqfSelectedPhrase[];
  private readonly phraseDirectory: ParsedLexicalIndex['phraseDirectory'];
  private readonly phraseStream: Uint8Array;
  private readonly termReferences: Map<number, VqfPhraseReference[]>;
  private readonly construction: {
    termCount: number;
    documentPostingCount: number;
    positionCount: number;
    constructionIntegers: number;
    microblockCount: number;
    phraseCount: number;
  };
  private query = emptyQueryStats();
  private readonly seenMicroblocks = new Set<number>();

  constructor(parsed: ParsedLexicalIndex) {
    this.streamOrder = parsed.streamOrder;
    this.postingStream = parsed.postingStream;
    this.microblocks = parsed.microblocks;
    this.phrases = parsed.phrases;
    this.phraseDirectory = parsed.phraseDirectory;
    this.phraseStream = parsed.phraseStream;
    this.termReferences = parsed.termReferences;
    const order = new Map(
      parsed.streamOrder.map((termId, index) => [termId, index])
    );
    for (let ordinal = 0; ordinal < parsed.directory.length; ordinal++) {
      const entry = parsed.directory[ordinal];
      this.terms.set(entry.termId, {
        order: order.get(entry.termId) ?? ordinal,
        ordinal,
        offset: entry.offset,
        length: entry.length,
        documentFrequency: entry.documentFrequency,
      });
    }
    this.construction = {
      termCount: parsed.statistics.termCount,
      documentPostingCount: parsed.statistics.documentPostingCount,
      positionCount: parsed.statistics.positionCount,
      constructionIntegers: parsed.statistics.physicalBytes,
      microblockCount: parsed.statistics.microblockCount,
      phraseCount: parsed.statistics.phraseCount,
    };
  }

  hasTerm(termId: number): boolean {
    this.query.termsLookedUp++;
    const found = this.terms.has(termId);
    if (!found) this.query.missingTermLookups++;
    return found;
  }

  documentFrequency(termId: number): number {
    const term = this.terms.get(termId);
    if (!term) throw new Error('Absent VQF posting term.');
    return term.documentFrequency;
  }

  termIds(): Iterable<number> {
    return this.streamOrder.slice();
  }

  termOrder(termId: number): number {
    const term = this.terms.get(termId);
    if (!term) throw new Error('Absent VQF posting term.');
    return term.order;
  }

  read(
    termId: number,
    options: LexicalPostingsReadOptions = {}
  ): Iterable<LexicalPosting> {
    if (!isPlainRecord(options)) {
      throw new Error('Expected plain VQF posting read options.');
    }
    const positionsOpt = ownField(options, 'positions');
    if (positionsOpt !== undefined && typeof positionsOpt !== 'boolean') {
      throw new Error('Expected boolean VQF posting positions option.');
    }
    const term = this.terms.get(termId);
    if (!term) throw new Error('Absent VQF posting term.');
    this.query.postingListsRead++;
    this.query.postingBytesRead += term.length;
    const blockIndex = this.microblocks.findIndex(
      (block) =>
        term.ordinal >= block.firstOrdinal && term.ordinal <= block.lastOrdinal
    );
    if (blockIndex >= 0) this.seenMicroblocks.add(blockIndex);
    const copyPositions = positionsOpt !== false;
    const reader = new VqfByteReader(
      this.postingStream.subarray(term.offset, term.offset + term.length)
    );
    const documents = readPostingList(
      reader,
      {
        maxTerms: 1_000_000,
        maxDocuments: 1_000_000,
        maxPositions: 16_000_000,
        maxBytes: 512 * 1024 * 1024,
        maxPhrases: 1_000_000,
      },
      1_000_000,
      16_000_000
    );
    reader.assertFinished();
    const references = this.termReferences.get(termId);
    let merged: VqfLexicalDocument[];
    if (references && references.length > 0) {
      for (const reference of references) {
        const entry = this.phraseDirectory[reference.phraseIndex];
        if (!entry) throw new Error('VQF phrase reference is out of range.');
        this.query.phraseStreamsRead++;
        this.query.phraseBytesRead += entry.length;
      }
      merged = mergePhrasePositions(documents, this.phrases, references);
    } else {
      merged = documents;
    }
    const out: LexicalPosting[] = [];
    for (const document of merged) {
      const termFrequency = document.positions.length;
      // mergePhrasePositions omits documents with zero positions.
      if (termFrequency === 0) continue;
      this.query.documentsVisited++;
      const positions = copyPositions ? document.positions : [];
      if (copyPositions) this.query.positionsCopied += termFrequency;
      out.push({
        blockId: document.blockId,
        positions,
        termFrequency,
      });
    }
    return out;
  }

  stats(): LexicalPostingsStats {
    return {
      ...this.construction,
      ...this.query,
      microblocksRead: this.seenMicroblocks.size,
    };
  }

  resetQueryStats(): void {
    this.query = emptyQueryStats();
    this.seenMicroblocks.clear();
  }
}

function emptyQueryStats(): {
  termsLookedUp: number;
  postingListsRead: number;
  documentsVisited: number;
  positionsCopied: number;
  missingTermLookups: number;
  microblocksRead: number;
  postingBytesRead: number;
  phraseStreamsRead: number;
  phraseBytesRead: number;
} {
  return {
    termsLookedUp: 0,
    postingListsRead: 0,
    documentsVisited: 0,
    positionsCopied: 0,
    missingTermLookups: 0,
    microblocksRead: 0,
    postingBytesRead: 0,
    phraseStreamsRead: 0,
    phraseBytesRead: 0,
  };
}

export function createVqfLexicalPostingsReader(
  bytes: Uint8Array,
  options: VqfLexicalIndexOptions = {}
): LexicalPostingsReader {
  const safeOptions = snapshotLexiconOptions(options);
  const limits = codecLimits(safeOptions.limits);
  const snapshot = snapshotUint8Array(
    bytes,
    'Expected VQF lexical-index bytes.'
  );
  const cached = readerCache.get(bytes);
  if (cached) {
    if (equalBytes(cached.snapshot, snapshot)) {
      checkParsedAgainstLimits(snapshot.length, cached.parsed, limits);
      return new VqfLexicalPostingsReader(cached.parsed);
    }
    readerCache.delete(bytes);
  }
  const parsed = parseLexicalIndex(snapshot, limits);
  const canonical = encodeBody(
    parsed.streams,
    {
      pageSize: parsed.pageSize,
      microblockTargetBytes: parsed.microblockTargetBytes,
      limits,
      phraseFactoring: parsed.phraseParameters ?? false,
    },
    limits
  );
  if (!equalBytes(canonical.bytes, snapshot)) {
    throw new Error('Non-canonical VQF lexical-index body.');
  }
  readerCache.set(bytes, { snapshot, parsed });
  return new VqfLexicalPostingsReader(parsed);
}

export function attachVqfLexicalIndex(
  pack: Pack,
  options: VqfLexicalIndexOptions = {}
): Pack {
  if (!isPlainRecord(pack)) {
    throw new Error('Expected plain Pack object.');
  }
  const safeOptions = snapshotLexiconOptions(options);
  const meta = ownField(pack, 'meta');
  const rawVersion =
    meta !== undefined && isPlainRecord(meta)
      ? ownField(meta, 'version')
      : undefined;
  const version = typeof rawVersion === 'number' ? rawVersion : 1;
  const encoded = encodeVqfLexicalIndexFromLegacy(
    ownField(pack, 'lexicon') as Map<string, number>,
    ownField(pack, 'postings') as Uint32Array,
    {
      ...safeOptions,
      offsetBlockIds: version >= 3,
    }
  );
  return { ...pack, vqfLexicalIndex: encoded.bytes };
}
