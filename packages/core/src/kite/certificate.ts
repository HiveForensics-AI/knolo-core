import { KiteError } from './errors.js';
import {
  KITE_CERTIFICATE_FORMAT,
  KITE_VERDICTS,
  KITE_WORLD_LABELS,
  type KiteCertificate,
  type KiteDerivation,
  type KiteSessionResult,
  type KiteVerdict,
  type KiteWorldLabel,
} from './types.js';

const SHA256_ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_ARRAY_LENGTH = 1_000_000;
const OBJ_KEYS = Object.keys;

const EXPECTED_CERTIFICATE_KEYS = [
  'agrees',
  'asOf',
  'baseWorld',
  'counterfactualChanges',
  'format',
  'invarianceRoot',
  'met',
  'negativeCollections',
  'obligationIds',
  'question',
  'semanticRoot',
  'sourcePartitions',
  'stateRoot',
  'unmet',
  'variantsChecked',
  'verdict',
  'witness',
  'worldsChecked',
] as const;

const EXPECTED_CERTIFICATE_KEY_SET = new Set<string>(EXPECTED_CERTIFICATE_KEYS);

interface NodeUtilTypes {
  isNativeError(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArrayBuffer(value: unknown): boolean;
  isSharedArrayBuffer(value: unknown): boolean;
  isDataView(value: unknown): boolean;
  isTypedArray(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isExternal(value: unknown): boolean;
  isKeyObject?(value: unknown): boolean;
  isCryptoKey?(value: unknown): boolean;
  isProxy?(value: unknown): boolean;
}

const IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_GET_OWN_DESC = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_SYMS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const NOOP = (): void => {};
const PROBE_TOKEN: object = {};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (
            id: string
          ) => { types?: NodeUtilTypes } | undefined;
        };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      return proc.getBuiltinModule('node:util')?.types;
    }
  } catch {
    // Non-Node or Node 20 runtime without process.getBuiltinModule.
  }
  return undefined;
})();

const HOST_BRAND_SYMBOLS: readonly symbol[] = (() => {
  const g = globalThis as Record<string, unknown>;
  const set = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () =>
      typeof g.EventTarget === 'function' &&
      new (g.EventTarget as new () => object)(),
    () =>
      typeof g.AbortController === 'function' &&
      new (g.AbortController as new () => object)(),
    () =>
      typeof g.AbortController === 'function' &&
      new (g.AbortController as new () => { signal: object })().signal,
    () =>
      typeof g.Headers === 'function' && new (g.Headers as new () => object)(),
    () =>
      typeof g.FormData === 'function' &&
      new (g.FormData as new () => object)(),
    () =>
      typeof g.Response === 'function' &&
      new (g.Response as new () => object)(),
    () =>
      typeof g.Request === 'function' &&
      new (g.Request as new (url: string) => object)('https://example.com'),
    () =>
      typeof g.Event === 'function' &&
      new (g.Event as new (t: string) => object)('x'),
    () =>
      typeof g.Blob === 'function' &&
      new (g.Blob as new (p: unknown[]) => object)([]),
    () =>
      typeof g.ReadableStream === 'function' &&
      new (g.ReadableStream as new () => object)(),
    () =>
      typeof g.WritableStream === 'function' &&
      new (g.WritableStream as new () => object)(),
    () =>
      typeof g.TransformStream === 'function' &&
      new (g.TransformStream as new () => object)(),
    () =>
      typeof g.TextEncoder === 'function' &&
      new (g.TextEncoder as new () => object)(),
    () =>
      typeof g.TextDecoder === 'function' &&
      new (g.TextDecoder as new () => object)(),
    () =>
      typeof g.URL === 'function' &&
      new (g.URL as new (u: string) => object)('https://example.com'),
    () =>
      typeof g.URLSearchParams === 'function' &&
      new (g.URLSearchParams as new () => object)(),
    () => {
      if (typeof g.MessageChannel !== 'function') return undefined;
      const mc = new (
        g.MessageChannel as new () => {
          port1: { close?: () => void };
          port2: { close?: () => void };
        }
      )();
      mc.port2?.close?.();
      return mc.port1;
    },
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of OBJ_GET_OWN_SYMS(inst)) {
          set.add(sym);
        }
        const closable = inst as { close?: () => void };
        if (typeof closable.close === 'function') closable.close();
      }
    } catch {
      // Ignore unavailable host constructors.
    }
  }
  return [...set];
})();

function getGlobalProtoGetter(
  name: string,
  prop: string
): Function | undefined {
  try {
    const ctor = (globalThis as Record<string, unknown>)[name] as
      { prototype?: object } | undefined;
    const fn = ctor?.prototype
      ? OBJ_GET_OWN_DESC(ctor.prototype, prop)?.get
      : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

function getGlobalProtoMethod(
  name: string,
  prop: string
): Function | undefined {
  try {
    const ctor = (globalThis as Record<string, unknown>)[name] as
      { prototype?: Record<string, unknown> } | undefined;
    const fn = ctor?.prototype?.[prop];
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProtoMethod(name: string, prop: string): Function | undefined {
  try {
    const intlObj = (
      globalThis as unknown as {
        Intl?: Record<string, { prototype?: Record<string, unknown> }>;
      }
    ).Intl;
    const fn = intlObj?.[name]?.prototype?.[prop];
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProtoGetter(name: string, prop: string): Function | undefined {
  try {
    const intlObj = (
      globalThis as unknown as { Intl?: Record<string, { prototype?: object }> }
    ).Intl;
    const proto = intlObj?.[name]?.prototype;
    const fn = proto ? OBJ_GET_OWN_DESC(proto, prop)?.get : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

const ALWAYS_BRAND_PROBES: ReadonlyArray<readonly [Function, unknown[]]> =
  (() => {
    const raw: Array<readonly [Function | undefined, unknown[]]> = [
      [getGlobalProtoMethod('WeakRef', 'deref'), []],
      [
        getGlobalProtoMethod('FinalizationRegistry', 'unregister'),
        [PROBE_TOKEN],
      ],
      [getGlobalProtoGetter('URL', 'href'), []],
      [getGlobalProtoMethod('URLSearchParams', 'has'), ['']],
      [getGlobalProtoGetter('Event', 'type'), []],
      [
        getGlobalProtoMethod('EventTarget', 'removeEventListener'),
        ['__knolo_probe__', NOOP],
      ],
      [getGlobalProtoGetter('AbortController', 'signal'), []],
      [getGlobalProtoGetter('AbortSignal', 'aborted'), []],
      [getGlobalProtoGetter('Blob', 'size'), []],
      [getGlobalProtoGetter('TextEncoder', 'encoding'), []],
      [getGlobalProtoGetter('TextDecoder', 'encoding'), []],
      [getGlobalProtoGetter('ReadableStream', 'locked'), []],
      [getGlobalProtoGetter('WritableStream', 'locked'), []],
      [getGlobalProtoGetter('TransformStream', 'readable'), []],
      [getGlobalProtoMethod('Headers', 'has'), ['x']],
      [getGlobalProtoMethod('FormData', 'has'), ['x']],
      [getGlobalProtoGetter('Response', 'status'), []],
      [getGlobalProtoGetter('Request', 'url'), []],
      [getGlobalProtoGetter('DOMException', 'name'), []],
      [getIntlProtoMethod('DateTimeFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('NumberFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('Collator', 'resolvedOptions'), []],
      [getIntlProtoMethod('PluralRules', 'resolvedOptions'), []],
      [getIntlProtoMethod('RelativeTimeFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('ListFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('Segmenter', 'resolvedOptions'), []],
      [getIntlProtoMethod('DisplayNames', 'resolvedOptions'), []],
      [getIntlProtoGetter('Locale', 'baseName'), []],
      [
        (() => {
          try {
            return (OBJ_GET_PROTO([][Symbol.iterator]()) as { next?: Function })
              .next;
          } catch {
            return undefined;
          }
        })(),
        [],
      ],
      [
        (() => {
          try {
            return (OBJ_GET_PROTO(''[Symbol.iterator]()) as { next?: Function })
              .next;
          } catch {
            return undefined;
          }
        })(),
        [],
      ],
      [
        (() => {
          try {
            return (OBJ_GET_PROTO('a'.matchAll(/a/g)) as { next?: Function })
              .next;
          } catch {
            return undefined;
          }
        })(),
        [],
      ],
    ];
    try {
      const hdrs = (
        globalThis as unknown as { Headers?: { prototype?: object } }
      ).Headers;
      if (hdrs?.prototype) {
        for (const sym of OBJ_GET_OWN_SYMS(hdrs.prototype)) {
          const getter = OBJ_GET_OWN_DESC(hdrs.prototype, sym)?.get;
          if (typeof getter === 'function') {
            let throwsOnPlain = false;
            try {
              REFLECT_APPLY(getter, {}, []);
            } catch {
              throwsOnPlain = true;
            }
            if (throwsOnPlain) raw.push([getter, []]);
          }
        }
      }
    } catch {
      // Ignore unavailable Headers prototype symbols.
    }
    return raw.filter(
      (entry): entry is readonly [Function, unknown[]] =>
        typeof entry[0] === 'function'
    );
  })();

const FALLBACK_JS_PROBES: ReadonlyArray<readonly [Function, unknown[]]> = (
  [
    [Date.prototype.valueOf, []],
    [OBJ_GET_OWN_DESC(RegExp.prototype, 'source')?.get, []],
    [OBJ_GET_OWN_DESC(Map.prototype, 'size')?.get, []],
    [OBJ_GET_OWN_DESC(Set.prototype, 'size')?.get, []],
    [WeakMap.prototype.has, [PROBE_TOKEN]],
    [WeakSet.prototype.has, [PROBE_TOKEN]],
    [Promise.prototype.then, [NOOP, NOOP]],
    [OBJ_GET_OWN_DESC(ArrayBuffer.prototype, 'byteLength')?.get, []],
    [getGlobalProtoGetter('SharedArrayBuffer', 'byteLength'), []],
    [OBJ_GET_OWN_DESC(DataView.prototype, 'byteLength')?.get, []],
    [Boolean.prototype.valueOf, []],
    [Number.prototype.valueOf, []],
    [String.prototype.valueOf, []],
    [Symbol.prototype.valueOf, []],
    [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
    [
      (() => {
        try {
          return (OBJ_GET_PROTO(new Map().entries()) as { next?: Function })
            .next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return (OBJ_GET_PROTO(new Set().values()) as { next?: Function })
            .next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return (OBJ_GET_PROTO((function* () {})()) as { return?: Function })
            .return;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
  ] as Array<readonly [Function | undefined, unknown[]]>
).filter(
  (entry): entry is readonly [Function, unknown[]] =>
    typeof entry[0] === 'function'
);

const TYPED_ARRAY_TAG_GETTER: (() => unknown) | undefined = (() => {
  try {
    return OBJ_GET_OWN_DESC(
      OBJ_GET_PROTO(Uint8Array.prototype),
      Symbol.toStringTag
    )?.get;
  } catch {
    return undefined;
  }
})();

const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = OBJ_GET_OWN_DESC(Error, 'stackTraceLimit');
  const canSuppress = Boolean(desc && desc.writable);
  const errorCtor = Error as { stackTraceLimit?: number };
  const prev = canSuppress ? errorCtor.stackTraceLimit : undefined;
  if (canSuppress) errorCtor.stackTraceLimit = 0;
  try {
    return fn();
  } finally {
    if (canSuppress) errorCtor.stackTraceLimit = prev;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (NODE_UTIL_TYPES !== undefined) {
    if (
      NODE_UTIL_TYPES.isNativeError(value) ||
      NODE_UTIL_TYPES.isDate(value) ||
      NODE_UTIL_TYPES.isMap(value) ||
      NODE_UTIL_TYPES.isSet(value) ||
      NODE_UTIL_TYPES.isRegExp(value) ||
      NODE_UTIL_TYPES.isPromise(value) ||
      NODE_UTIL_TYPES.isWeakMap(value) ||
      NODE_UTIL_TYPES.isWeakSet(value) ||
      NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
      NODE_UTIL_TYPES.isArrayBuffer(value) ||
      NODE_UTIL_TYPES.isSharedArrayBuffer(value) ||
      NODE_UTIL_TYPES.isDataView(value) ||
      NODE_UTIL_TYPES.isTypedArray(value) ||
      NODE_UTIL_TYPES.isArgumentsObject(value) ||
      NODE_UTIL_TYPES.isGeneratorObject(value) ||
      NODE_UTIL_TYPES.isMapIterator(value) ||
      NODE_UTIL_TYPES.isSetIterator(value) ||
      NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
      NODE_UTIL_TYPES.isExternal(value) ||
      (typeof NODE_UTIL_TYPES.isKeyObject === 'function' &&
        NODE_UTIL_TYPES.isKeyObject(value)) ||
      (typeof NODE_UTIL_TYPES.isCryptoKey === 'function' &&
        NODE_UTIL_TYPES.isCryptoKey(value))
    ) {
      return true;
    }
  } else {
    try {
      if (value instanceof Error) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_GETTER !== undefined) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_GETTER, value, []) !== undefined)
          return true;
      } catch {
        // not a TypedArray
      }
    }
  }
  for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
    if (REFLECT_APPLY(HAS_OWN, value, [HOST_BRAND_SYMBOLS[i]])) return true;
  }
  return withSuppressedStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined) {
      for (let i = 0; i < FALLBACK_JS_PROBES.length; i += 1) {
        const [fn, args] = FALLBACK_JS_PROBES[i];
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          // not this built-in slot
        }
      }
    }
    for (let i = 0; i < ALWAYS_BRAND_PROBES.length; i += 1) {
      const [fn, args] = ALWAYS_BRAND_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        // not this built-in slot
      }
    }
    return false;
  });
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    const canCache =
      NODE_UTIL_TYPES !== undefined &&
      NODE_UTIL_TYPES.isProxy?.(value) === false;
    if (canCache && CLEARED_PLAIN_OBJECTS.has(value)) return true;
    if (hasBuiltinBrand(value)) return false;
    if (canCache) CLEARED_PLAIN_OBJECTS.add(value);
    return true;
  } catch {
    return false;
  }
}

function readOwnSinglePass(
  value: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const desc = OBJ_GET_OWN_DESC(value, key);
    if (!desc) {
      return { ok: true, present: false, value: undefined };
    }
    if (REFLECT_APPLY(HAS_OWN, desc, ['get'])) {
      const getter = desc.get;
      return {
        ok: true,
        present: true,
        value:
          typeof getter === 'function'
            ? REFLECT_APPLY(getter, value, [])
            : undefined,
      };
    }
    return { ok: true, present: true, value: desc.value };
  } catch {
    return { ok: false };
  }
}

function requireOwn(
  obj: object,
  key: string,
  path: string,
  message: string
): unknown {
  const field = readOwnSinglePass(obj, key);
  if (!field.ok || !field.present) {
    throw new KiteError('KITE_CERTIFICATE_MISMATCH', message, path);
  }
  return field.value;
}

function readOptionalOwn(
  obj: object,
  key: string,
  path: string,
  message: string
): { present: boolean; value: unknown } {
  const field = readOwnSinglePass(obj, key);
  if (!field.ok) {
    throw new KiteError('KITE_CERTIFICATE_MISMATCH', message, path);
  }
  return { present: field.present, value: field.value };
}

function snapshotIdList(value: unknown, path: string): string[] {
  let isArr = false;
  try {
    isArr = IS_ARRAY(value);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const arr = value as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    const elem = readOwnSinglePass(arr, String(i));
    if (!elem.ok || !elem.present || !isPlainObjectCore(elem.value)) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    const idField = readOwnSinglePass(elem.value, 'id');
    if (
      !idField.ok ||
      !idField.present ||
      typeof idField.value !== 'string' ||
      idField.value.trim().length === 0
    ) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    out.push(idField.value);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (!Object.is(endLen, len)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  return out;
}

export function certificateFromResult(
  result: Pick<
    KiteSessionResult,
    | 'verdict'
    | 'question'
    | 'asOf'
    | 'stateRoot'
    | 'semanticRoot'
    | 'worldsChecked'
    | 'agrees'
    | 'witness'
    | 'met'
    | 'unmet'
    | 'dependencies'
    | 'bounds'
  >,
  derivation: KiteDerivation
): KiteCertificate | null {
  if (!isPlainObjectCore(result) || !isPlainObjectCore(derivation)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate source result and derivation must be objects.',
      'certificate'
    );
  }
  const resVerdictField = readOptionalOwn(
    result,
    'verdict',
    'certificate.verdict',
    'Certificate source result verdict could not be read.'
  );
  const derivVerdictField = readOptionalOwn(
    derivation,
    'verdict',
    'certificate.verdict',
    'Certificate derivation verdict could not be read.'
  );
  const baseWorldField = readOptionalOwn(
    derivation,
    'baseWorld',
    'certificate.baseWorld',
    'Certificate derivation baseWorld could not be read.'
  );
  const invarianceRootField = readOptionalOwn(
    derivation,
    'invarianceRoot',
    'certificate.invarianceRoot',
    'Certificate derivation invarianceRoot could not be read.'
  );
  if (
    resVerdictField.value === 'BOUND_EXCEEDED' ||
    derivVerdictField.value === 'BOUND_EXCEEDED' ||
    baseWorldField.value === null ||
    invarianceRootField.value === null
  ) {
    return null;
  }
  const boundsVal = requireOwn(
    result,
    'bounds',
    'certificate.bounds',
    'Certificate source result bounds is missing.'
  );
  if (!isPlainObjectCore(boundsVal)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate source result bounds must be a plain object.',
      'certificate.bounds'
    );
  }
  const depsVal = requireOwn(
    result,
    'dependencies',
    'certificate.dependencies',
    'Certificate source result dependencies is missing.'
  );
  if (!isPlainObjectCore(depsVal)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate source result dependencies must be a plain object.',
      'certificate.dependencies'
    );
  }
  const witnessField = readOptionalOwn(
    result,
    'witness',
    'certificate.witness',
    'Certificate source result witness could not be read.'
  );
  let witnessIds: string[] | null = null;
  if (witnessField.value !== null && witnessField.value !== undefined) {
    if (!isPlainObjectCore(witnessField.value)) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate witness must be a plain object or null.',
        'certificate.witness'
      );
    }
    const changeIdsVal = requireOwn(
      witnessField.value,
      'changeIds',
      'certificate.witness',
      'Certificate witness changeIds is missing.'
    );
    witnessIds = stringsOf(changeIdsVal, 'certificate.witness');
  }

  return parseKiteCertificate({
    format: KITE_CERTIFICATE_FORMAT,
    verdict: resVerdictField.value,
    baseWorld: baseWorldField.value,
    question: requireOwn(
      result,
      'question',
      'certificate.question',
      'Certificate question is missing.'
    ),
    asOf: requireOwn(
      result,
      'asOf',
      'certificate.asOf',
      'Certificate asOf is missing.'
    ),
    stateRoot: requireOwn(
      result,
      'stateRoot',
      'certificate.stateRoot',
      'Certificate stateRoot is missing.'
    ),
    semanticRoot: requireOwn(
      result,
      'semanticRoot',
      'certificate.semanticRoot',
      'Certificate semanticRoot is missing.'
    ),
    invarianceRoot: invarianceRootField.value,
    worldsChecked: requireOwn(
      result,
      'worldsChecked',
      'certificate.worldsChecked',
      'Certificate worldsChecked is missing.'
    ),
    agrees: requireOwn(
      result,
      'agrees',
      'certificate.agrees',
      'Certificate agrees is missing.'
    ),
    witness: witnessIds,
    variantsChecked: requireOwn(
      boundsVal,
      'variantsChecked',
      'certificate.variantsChecked',
      'Certificate variantsChecked is missing.'
    ),
    counterfactualChanges: requireOwn(
      boundsVal,
      'counterfactualChanges',
      'certificate.counterfactualChanges',
      'Certificate counterfactualChanges is missing.'
    ),
    met: snapshotIdList(
      requireOwn(
        result,
        'met',
        'certificate.met',
        'Certificate met is missing.'
      ),
      'certificate.met'
    ),
    unmet: snapshotIdList(
      requireOwn(
        result,
        'unmet',
        'certificate.unmet',
        'Certificate unmet is missing.'
      ),
      'certificate.unmet'
    ),
    negativeCollections: stringsOf(
      requireOwn(
        depsVal,
        'negativeCollections',
        'certificate.negativeCollections',
        'Certificate negativeCollections is missing.'
      ),
      'certificate.negativeCollections'
    ),
    obligationIds: stringsOf(
      requireOwn(
        depsVal,
        'obligationIds',
        'certificate.obligationIds',
        'Certificate obligationIds is missing.'
      ),
      'certificate.obligationIds'
    ),
    sourcePartitions: stringsOf(
      requireOwn(
        depsVal,
        'sourcePartitions',
        'certificate.sourcePartitions',
        'Certificate sourcePartitions is missing.'
      ),
      'certificate.sourcePartitions'
    ),
  });
}

export function parseKiteCertificate(input: unknown): KiteCertificate {
  if (!isPlainObjectCore(input)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate must be an object.',
      'certificate'
    );
  }
  let keys: string[];
  try {
    keys = OBJ_KEYS(input);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate fields do not match knolo-kite-certificate-1.',
      'certificate'
    );
  }
  if (keys.length !== EXPECTED_CERTIFICATE_KEYS.length) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate fields do not match knolo-kite-certificate-1.',
      'certificate'
    );
  }
  const seenKeys = new Set<string>();
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!EXPECTED_CERTIFICATE_KEY_SET.has(key) || seenKeys.has(key)) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate fields do not match knolo-kite-certificate-1.',
        'certificate'
      );
    }
    seenKeys.add(key);
  }
  const snap: Record<string, unknown> = Object.create(null);
  for (let i = 0; i < EXPECTED_CERTIFICATE_KEYS.length; i += 1) {
    const key = EXPECTED_CERTIFICATE_KEYS[i];
    const field = readOwnSinglePass(input, key);
    if (!field.ok || !field.present) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate fields do not match knolo-kite-certificate-1.',
        `certificate.${key}`
      );
    }
    snap[key] = field.value;
  }
  if (snap.format !== KITE_CERTIFICATE_FORMAT) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate format is not knolo-kite-certificate-1.',
      'certificate.format'
    );
  }
  if (snap.verdict === 'BOUND_EXCEEDED') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'An unfinished search is not a certificate.',
      'certificate.verdict'
    );
  }
  const verdict = verdictOf(snap.verdict);
  const baseWorld = labelOf(snap.baseWorld);
  const worldsChecked = positiveCountOf(
    snap.worldsChecked,
    'certificate.worldsChecked'
  );
  const agrees = booleanOf(snap.agrees, 'certificate.agrees');
  const witness = witnessOf(snap.witness);
  const variantsChecked = positiveCountOf(
    snap.variantsChecked,
    'certificate.variantsChecked'
  );
  const counterfactualChanges = countOf(
    snap.counterfactualChanges,
    'certificate.counterfactualChanges'
  );
  if (worldsChecked !== variantsChecked) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate worldsChecked must match variantsChecked.',
      'certificate.variantsChecked'
    );
  }
  if (agrees && witness !== null) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'An agreeing certificate cannot include a counterfactual witness.',
      'certificate.witness'
    );
  }
  const expectedChanges = witness ? witness.length : 0;
  if (counterfactualChanges !== expectedChanges) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate counterfactualChanges must match witness length.',
      'certificate.counterfactualChanges'
    );
  }
  return {
    format: KITE_CERTIFICATE_FORMAT,
    verdict,
    baseWorld,
    question: textOf(snap.question, 'certificate.question'),
    asOf: nullableIsoDateOf(snap.asOf, 'certificate.asOf'),
    stateRoot: rootOf(snap.stateRoot, 'certificate.stateRoot'),
    semanticRoot: nullableRootOf(snap.semanticRoot, 'certificate.semanticRoot'),
    invarianceRoot: rootOf(snap.invarianceRoot, 'certificate.invarianceRoot'),
    worldsChecked,
    agrees,
    witness,
    variantsChecked,
    counterfactualChanges,
    met: stringsOf(snap.met, 'certificate.met'),
    unmet: stringsOf(snap.unmet, 'certificate.unmet'),
    negativeCollections: stringsOf(
      snap.negativeCollections,
      'certificate.negativeCollections'
    ),
    obligationIds: stringsOf(snap.obligationIds, 'certificate.obligationIds'),
    sourcePartitions: stringsOf(
      snap.sourcePartitions,
      'certificate.sourcePartitions'
    ),
  };
}

export function sameCertificate(
  actual: KiteCertificate,
  claimed: KiteCertificate
): boolean {
  return (
    JSON.stringify(parseKiteCertificate(actual)) ===
    JSON.stringify(parseKiteCertificate(claimed))
  );
}

function verdictOf(value: unknown): Exclude<KiteVerdict, 'BOUND_EXCEEDED'> {
  if (
    typeof value === 'string' &&
    value !== 'BOUND_EXCEEDED' &&
    (KITE_VERDICTS as readonly string[]).includes(value)
  ) {
    return value as Exclude<KiteVerdict, 'BOUND_EXCEEDED'>;
  }
  throw new KiteError(
    'KITE_CERTIFICATE_MISMATCH',
    'Certificate verdict is not a KITE verdict.',
    'certificate.verdict'
  );
}

function labelOf(value: unknown): KiteWorldLabel {
  if (
    typeof value === 'string' &&
    (KITE_WORLD_LABELS as readonly string[]).includes(value)
  ) {
    return value as KiteWorldLabel;
  }
  throw new KiteError(
    'KITE_CERTIFICATE_MISMATCH',
    'Certificate base world is not a KITE world label.',
    'certificate.baseWorld'
  );
}

function textOf(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate text is missing.',
      path
    );
  }
  return value;
}

function rootOf(value: unknown, path: string): string {
  if (typeof value !== 'string' || !SHA256_ROOT_PATTERN.test(value)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate root must be a sha256 digest.',
      path
    );
  }
  return value;
}

function nullableRootOf(value: unknown, path: string): string | null {
  if (value === null) return null;
  return rootOf(value, path);
}

function nullableIsoDateOf(value: unknown, path: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate asOf must be an ISO calendar date.',
      path
    );
  }
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate asOf must be an ISO calendar date.',
      path
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Date.UTC maps years 0-99 to 1900-1999, so set the year explicitly, as
  // parseAsOf does when the session accepts the date.
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate asOf must be an ISO calendar date.',
      path
    );
  }
  return value;
}

function booleanOf(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate flag must be a boolean.',
      path
    );
  }
  return value;
}

function countOf(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate count is invalid.',
      path
    );
  }
  return value;
}

function positiveCountOf(value: unknown, path: string): number {
  const count = countOf(value, path);
  if (count < 1) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate count must be at least 1.',
      path
    );
  }
  return count;
}

function stringsOf(value: unknown, path: string): string[] {
  let isArr = false;
  try {
    isArr = IS_ARRAY(value);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const arr = value as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const out: string[] = [];
  for (let index = 0; index < len; index += 1) {
    const elem = readOwnSinglePass(arr, String(index));
    if (
      !elem.ok ||
      !elem.present ||
      typeof elem.value !== 'string' ||
      elem.value.trim().length === 0
    ) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    out.push(elem.value);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (!Object.is(endLen, len)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  return out;
}

function witnessOf(value: unknown): string[] | null {
  if (value === null) return null;
  const items = stringsOf(value, 'certificate.witness');
  if (items.length === 0) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate witness must not be empty.',
      'certificate.witness'
    );
  }
  return items;
}
