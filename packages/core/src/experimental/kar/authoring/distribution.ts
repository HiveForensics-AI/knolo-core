import { sha256Hex } from '../../../utils/sha256.js';
import { canonicalize, digest } from '../canonicalize.js';
import { semanticRootOf } from '../graph.js';
import { createKarSession } from '../session.js';
import { KarError, type KarSidecarV1 } from '../types.js';
import { validateKarSidecar } from '../validate.js';
import type { KarImageInput } from '../v5.js';
import { openEvidenceCatalog } from './catalog.js';
import { KAR_DISTRIBUTION_FORMAT } from './constants.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';

export type KarDistributionManifest = {
  format: typeof KAR_DISTRIBUTION_FORMAT;
  image: {
    file: string;
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
    sha256: string;
  };
  kar: {
    file: string;
    semanticRoot: string;
    sha256: string;
  };
};

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function copyIntrinsicUint8Array(raw: unknown): Uint8Array | null {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !TYPED_ARRAY_TAG_GETTER ||
    !TYPED_ARRAY_BUFFER_GETTER ||
    !TYPED_ARRAY_BYTE_OFFSET_GETTER ||
    !TYPED_ARRAY_BYTE_LENGTH_GETTER
  ) {
    return null;
  }
  try {
    if (Reflect.apply(TYPED_ARRAY_TAG_GETTER, raw, []) !== 'Uint8Array')
      return null;
    const buffer = Reflect.apply(
      TYPED_ARRAY_BUFFER_GETTER,
      raw,
      []
    ) as ArrayBufferLike;
    const byteOffset = Reflect.apply(TYPED_ARRAY_BYTE_OFFSET_GETTER, raw, []);
    const byteLength = Reflect.apply(TYPED_ARRAY_BYTE_LENGTH_GETTER, raw, []);
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      !Number.isSafeInteger(byteOffset) ||
      !Number.isSafeInteger(byteLength) ||
      byteOffset < 0 ||
      byteLength < 0 ||
      Object.is(byteOffset, -0) ||
      Object.is(byteLength, -0)
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
      try {
        const backingLen = Reflect.apply(
          ARRAY_BUFFER_BYTE_LENGTH_GETTER,
          buffer,
          []
        );
        if ((buffer as { detached?: unknown }).detached === true) return null;
        if (backingLen === 0) {
          try {
            new Uint8Array(buffer as ArrayBuffer);
          } catch {
            return null;
          }
        }
        if (byteOffset + byteLength > backingLen) return null;
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
          const sharedLen = Reflect.apply(
            SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
            buffer,
            []
          );
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    return new Uint8Array(new Uint8Array(buffer, byteOffset, byteLength));
  } catch {
    return null;
  }
}

function safeReadOwn(
  input: unknown,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    if (!isPlain(input)) return { ok: false };
    return { ok: true, value: own(input, key) };
  } catch {
    return { ok: false };
  }
}

export function hashBytes(bytes: Uint8Array): string {
  const copy = copyIntrinsicUint8Array(bytes);
  if (!copy) {
    throw new TypeError('hashBytes requires a non-detached Uint8Array.');
  }
  return `sha256-${sha256Hex(copy)}`;
}

export function buildDistributionFiles(input: {
  image: Uint8Array;
  graphBytes: Uint8Array;
  graph: unknown;
}):
  | {
      ok: true;
      manifest: KarDistributionManifest;
      files: Record<string, Uint8Array>;
    }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphBytesField = safeReadOwn(input, 'graphBytes');
  const graphField = safeReadOwn(input, 'graph');
  if (!imageField.ok || !graphBytesField.ok || !graphField.ok) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          '',
          'Distribution input must be a plain object.'
        ),
      ],
    };
  }
  const imageBytes = copyIntrinsicUint8Array(imageField.value);
  if (!imageBytes) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'image',
          'Distribution image must be a non-detached Uint8Array.'
        ),
      ],
    };
  }
  const graphBytes = copyIntrinsicUint8Array(graphBytesField.value);
  if (!graphBytes) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'graphBytes',
          'Distribution graphBytes must be a non-detached Uint8Array.'
        ),
      ],
    };
  }
  const opened = openEvidenceCatalog(imageBytes);
  if (!opened.ok) return opened;
  const sidecar = validateKarSidecar(graphField.value);
  if (!sidecar.ok) {
    return {
      ok: false,
      diagnostics: sidecar.errors.map((error) =>
        diagnostic('error', error.code, error.path, error.message)
      ),
    };
  }
  const mismatch = bindingMismatch(sidecar.value, opened.catalog);
  if (mismatch) return { ok: false, diagnostics: [mismatch] };
  const semanticRoot = semanticRootOf(sidecar.value.graph);
  const manifest: KarDistributionManifest = {
    format: KAR_DISTRIBUTION_FORMAT,
    image: {
      file: 'knowledge.knolo',
      stateRoot: opened.catalog.stateRoot,
      objectRoot: opened.catalog.objectRoot,
      commitDigest: opened.catalog.commitDigest,
      knowledgeRoot: opened.catalog.knowledgeRoot,
      sha256: `sha256-${sha256Hex(imageBytes)}`,
    },
    kar: {
      file: 'knowledge.kar.json',
      semanticRoot,
      sha256: `sha256-${sha256Hex(graphBytes)}`,
    },
  };
  const encoder = new TextEncoder();
  return {
    ok: true,
    manifest,
    files: {
      'knowledge.knolo': imageBytes,
      'knowledge.kar.json': graphBytes,
      'kar-manifest.json': encoder.encode(`${canonicalize(manifest)}\n`),
    },
  };
}

export function loadKarBundle(input: {
  image: Uint8Array;
  graph: unknown;
  manifest: unknown;
  graphBytes?: Uint8Array;
}):
  | { ok: true; semanticRoot: string; manifest: KarDistributionManifest }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphField = safeReadOwn(input, 'graph');
  const manifestField = safeReadOwn(input, 'manifest');
  const graphBytesField = safeReadOwn(input, 'graphBytes');
  if (
    !imageField.ok ||
    !graphField.ok ||
    !manifestField.ok ||
    !graphBytesField.ok
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          '',
          'Bundle input must be a plain object.'
        ),
      ],
    };
  }
  const manifest = interpretManifest(manifestField.value);
  if (!manifest.ok) return manifest;
  const imageBytes = copyIntrinsicUint8Array(imageField.value);
  if (!imageBytes) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'image',
          'Bundle image must be a non-detached Uint8Array.'
        ),
      ],
    };
  }
  if (`sha256-${sha256Hex(imageBytes)}` !== manifest.value.image.sha256) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'image.sha256',
          'Image bytes do not match the distribution manifest.'
        ),
      ],
    };
  }
  if (graphBytesField.value !== undefined) {
    const graphBytes = copyIntrinsicUint8Array(graphBytesField.value);
    if (
      !graphBytes ||
      `sha256-${sha256Hex(graphBytes)}` !== manifest.value.kar.sha256
    ) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_MANIFEST_MISMATCH',
            'kar.sha256',
            'CEG bytes do not match the distribution manifest.'
          ),
        ],
      };
    }
  }
  try {
    const session = createKarSession({
      image: imageBytes,
      graph: graphField.value,
    });
    if (
      session.image.stateRoot !== manifest.value.image.stateRoot ||
      session.image.objectRoot !== manifest.value.image.objectRoot ||
      session.image.commitDigest !== manifest.value.image.commitDigest ||
      session.image.knowledgeRoot !== manifest.value.image.knowledgeRoot ||
      session.roots.semanticRoot !== manifest.value.kar.semanticRoot
    ) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_MANIFEST_MISMATCH',
            'manifest',
            'Manifest roots do not match the mounted image and CEG.'
          ),
        ],
      };
    }
    return {
      ok: true,
      semanticRoot: session.roots.semanticRoot,
      manifest: manifest.value,
    };
  } catch (error) {
    if (error instanceof KarError) {
      const stale = error.code === 'KAR_GRAPH_NOT_BOUND';
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            stale ? 'CEG_STALE_IMAGE' : error.code,
            'graph',
            stale
              ? 'CEG was compiled against a different image state. Recompile from the CEG Source.'
              : error.message
          ),
        ],
      };
    }
    throw error;
  }
}

function checkCegFreshnessInternal(
  image: KarImageInput,
  graph: unknown
):
  | { ok: true; semanticRoot: string; sidecar: KarSidecarV1 }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const opened = openEvidenceCatalog(image);
  if (!opened.ok) return opened;
  const sidecar = validateKarSidecar(graph);
  if (!sidecar.ok) {
    return {
      ok: false,
      diagnostics: sidecar.errors.map((error) =>
        diagnostic('error', error.code, error.path, error.message)
      ),
    };
  }
  const mismatch = bindingMismatch(sidecar.value, opened.catalog);
  if (mismatch) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_STALE_IMAGE',
          mismatch.path,
          'CEG was compiled against a different image state. Recompile from the CEG Source.'
        ),
      ],
    };
  }
  const unresolved = sidecar.value.graph.bindings.some(
    (binding) =>
      !opened.catalog.objects.some((object) => object.id === binding.evidenceId)
  );
  if (unresolved) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_EVIDENCE_NOT_FOUND',
          'bindings',
          'A binding names evidence that is not in this image.'
        ),
      ],
    };
  }
  return {
    ok: true,
    semanticRoot: semanticRootOf(sidecar.value.graph),
    sidecar: sidecar.value,
  };
}

export function checkCegFreshness(input: {
  image: KarImageInput;
  graph: unknown;
}):
  | { ok: true; semanticRoot: string }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphField = safeReadOwn(input, 'graph');
  if (!imageField.ok || !graphField.ok) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_IMAGE_MISMATCH',
          '',
          'Freshness input must be a plain object.'
        ),
      ],
    };
  }
  const fresh = checkCegFreshnessInternal(
    imageField.value as KarImageInput,
    graphField.value
  );
  if (!fresh.ok) return fresh;
  return { ok: true, semanticRoot: fresh.semanticRoot };
}

export function validateCegBuild(input: {
  image: KarImageInput;
  graph: unknown;
  build: unknown;
  graphBytes?: Uint8Array;
}):
  | { ok: true; semanticRoot: string }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphField = safeReadOwn(input, 'graph');
  const buildField = safeReadOwn(input, 'build');
  if (!imageField.ok || !graphField.ok || !buildField.ok) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_IMAGE_MISMATCH',
          '',
          'Build validation input must be a plain object.'
        ),
      ],
    };
  }
  const fresh = checkCegFreshnessInternal(
    imageField.value as KarImageInput,
    graphField.value
  );
  if (!fresh.ok) return fresh;
  const build = interpretBuild(buildField.value);
  if (!build.ok) return build;
  const sidecar = fresh.sidecar;
  const diagnostics: CegDiagnostic[] = [];
  if (build.value.identity.semanticRoot !== fresh.semanticRoot) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMAGE_MISMATCH',
        'identity.semanticRoot',
        'Build record semanticRoot does not match the graph.'
      )
    );
  }
  if (build.value.identity.sidecarDigest !== digest(sidecar)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMAGE_MISMATCH',
        'identity.sidecarDigest',
        'Build record sidecar digest does not match the graph.'
      )
    );
  }
  if (
    build.value.identity.image.knowledgeRoot !== sidecar.knowledgeRoot ||
    build.value.identity.image.stateRoot !== sidecar.stateRoot ||
    build.value.identity.image.objectRoot !== sidecar.objectRoot ||
    build.value.identity.image.commitDigest !== sidecar.commitDigest
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_IMAGE_MISMATCH',
        'identity.image',
        'Build record image identity does not match the sidecar.'
      )
    );
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, semanticRoot: fresh.semanticRoot };
}

function bindingMismatch(
  sidecar: KarSidecarV1,
  catalog: {
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
  }
): CegDiagnostic | null {
  if (
    sidecar.stateRoot !== catalog.stateRoot ||
    sidecar.objectRoot !== catalog.objectRoot ||
    sidecar.commitDigest !== catalog.commitDigest
  ) {
    return diagnostic(
      'error',
      'CEG_IMAGE_MISMATCH',
      'stateRoot',
      'Sidecar image roots do not match the mounted Knowledge Image.'
    );
  }
  if (
    sidecar.knowledgeRoot !== catalog.knowledgeRoot ||
    sidecar.graph.knowledgeRoot !== catalog.knowledgeRoot
  ) {
    return diagnostic(
      'error',
      'CEG_IMAGE_MISMATCH',
      'knowledgeRoot',
      'Sidecar knowledgeRoot does not match the frozen KAR projection.'
    );
  }
  return null;
}

const SHA256_DIGEST = /^sha256-[0-9a-f]{64}$/;

function interpretManifest(
  value: unknown
):
  | { ok: true; value: KarDistributionManifest }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isPlain(value)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          '',
          'Distribution manifest must be an object.'
        ),
      ],
    };
  }
  const format = own(value, 'format');
  const image = own(value, 'image');
  const kar = own(value, 'kar');
  if (format !== KAR_DISTRIBUTION_FORMAT || !isPlain(image) || !isPlain(kar)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'format',
          'Manifest format must be kar-distribution-1.'
        ),
      ],
    };
  }
  if (extraKeys(value, ['format', 'image', 'kar'])) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'manifest',
          'Distribution manifest has an unknown field.'
        ),
      ],
    };
  }
  if (
    extraKeys(image, [
      'file',
      'stateRoot',
      'objectRoot',
      'commitDigest',
      'knowledgeRoot',
      'sha256',
    ])
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'image',
          'Distribution image record has an unknown field.'
        ),
      ],
    };
  }
  if (extraKeys(kar, ['file', 'semanticRoot', 'sha256'])) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'kar',
          'Distribution CEG record has an unknown field.'
        ),
      ],
    };
  }
  const imageFile = own(image, 'file');
  const stateRoot = own(image, 'stateRoot');
  const objectRoot = own(image, 'objectRoot');
  const commitDigest = own(image, 'commitDigest');
  const knowledgeRoot = own(image, 'knowledgeRoot');
  const imageSha256 = own(image, 'sha256');
  if (
    imageFile !== 'knowledge.knolo' ||
    !isDigest(stateRoot) ||
    !isDigest(objectRoot) ||
    !isDigest(commitDigest) ||
    !isDigest(knowledgeRoot) ||
    !isDigest(imageSha256)
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'image',
          'Distribution image record is missing required fields or has invalid digests.'
        ),
      ],
    };
  }
  const karFile = own(kar, 'file');
  const semanticRoot = own(kar, 'semanticRoot');
  const karSha256 = own(kar, 'sha256');
  if (
    karFile !== 'knowledge.kar.json' ||
    !isDigest(semanticRoot) ||
    !isDigest(karSha256)
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_MANIFEST_MISMATCH',
          'kar',
          'Distribution CEG record is missing required fields or has invalid digests.'
        ),
      ],
    };
  }
  return {
    ok: true,
    value: {
      format: KAR_DISTRIBUTION_FORMAT,
      image: {
        file: 'knowledge.knolo',
        stateRoot,
        objectRoot,
        commitDigest,
        knowledgeRoot,
        sha256: imageSha256,
      },
      kar: {
        file: 'knowledge.kar.json',
        semanticRoot,
        sha256: karSha256,
      },
    },
  };
}

function own(value: Record<string, unknown>, key: string): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(value, key)
      ? value[key]
      : undefined;
  } catch {
    return undefined;
  }
}

function isDigest(value: unknown): value is string {
  return typeof value === 'string' && SHA256_DIGEST.test(value);
}

type HostTypeCheck = (value: unknown) => boolean;

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP = (): void => {};
const WEAK_PROBE: object = {};
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS_CACHE = WeakSet.prototype.has;
const WEAK_SET_ADD_CACHE = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

const UTIL_TYPES = ((): Record<string, HostTypeCheck> | undefined => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => Record<string, HostTypeCheck> | undefined;
      };
    };
    return host.process?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const HOST_BRAND_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isRegExp',
  'isMap',
  'isSet',
  'isWeakMap',
  'isWeakSet',
  'isPromise',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isExternal',
  'isAsyncFunction',
  'isDataView',
  'isTypedArray',
  'isKeyObject',
  'isCryptoKey',
] as const;

const HOST_BRAND_CHECKS: HostTypeCheck[] = UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => UTIL_TYPES[name]).filter(
      (fn): fn is HostTypeCheck => typeof fn === 'function'
    )
  : [];
const HOST_IS_PROMISE =
  typeof UTIL_TYPES?.isPromise === 'function'
    ? UTIL_TYPES.isPromise
    : undefined;
const HOST_IS_PROXY =
  typeof UTIL_TYPES?.isProxy === 'function' ? UTIL_TYPES.isProxy : undefined;

function getterOf(
  proto: object | undefined,
  key: string
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((item): item is symbol => typeof item === 'symbol')
);
const DOM_EXCEPTION_PROTO: object | undefined =
  typeof DOMException === 'function' &&
  typeof DOMException.prototype === 'object' &&
  DOMException.prototype !== null
    ? DOMException.prototype
    : undefined;

const DOM_EXCEPTION_GETTER: Function | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOM_EXCEPTION_PROTO) {
    return undefined;
  }
  let strippedNull: object;
  let strippedObj: object;
  try {
    strippedNull = Object.setPrototypeOf(new DOMException(''), null);
    strippedObj = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const plainEmpty = {};
  const plainFields = { name: 'x', message: 'y', code: 1 };
  for (const key of ['name', 'message', 'code']) {
    const getter = getterOf(DOM_EXCEPTION_PROTO, key);
    if (!getter) continue;
    let throwsOnEmpty = false;
    try {
      Reflect.apply(getter, plainEmpty, []);
    } catch {
      throwsOnEmpty = true;
    }
    if (!throwsOnEmpty) continue;
    let throwsOnFields = false;
    try {
      Reflect.apply(getter, plainFields, []);
    } catch {
      throwsOnFields = true;
    }
    if (!throwsOnFields) continue;
    try {
      Reflect.apply(getter, strippedNull, []);
      Reflect.apply(getter, strippedObj, []);
      return getter;
    } catch {
      // getter does not succeed on stripped DOMException
    }
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function hasDomExceptionBrandSymbol(value: object): boolean {
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length === 0) return false;
  try {
    for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
      if (Reflect.apply(OBJ_HAS_OWN, value, [sym])) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

const MAP_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(new Map().entries());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(new Set().values());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf([].values());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf(''[Symbol.iterator]());
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITER_NEXT: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf('a'.matchAll(/a/g));
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SYNC_GEN_RETURN: Function | undefined = (() => {
  try {
    const proto = Object.getPrototypeOf((function* () {})());
    return typeof proto?.return === 'function' ? proto.return : undefined;
  } catch {
    return undefined;
  }
})();

type BrandProbe = [Function | undefined, unknown[]];

const ALWAYS_PROBES: BrandProbe[] = [
  [DOM_EXCEPTION_GETTER, []],
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE],
  ],
  [typeof URL === 'function' ? getterOf(URL.prototype, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortController === 'function'
      ? getterOf(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
];

const SYMBOL_GUARDED_PROBES: BrandProbe[] = [
  [
    typeof Blob === 'function' ? getterOf(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getterOf(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
];

const FALLBACK_PROBES: BrandProbe[] = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [WEAK_PROBE]],
  [WeakSet.prototype.has, [WEAK_PROBE]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [getterOf(RegExp.prototype, 'source'), []],
  [getterOf(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getterOf(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [PROMISE_THEN, [NOOP, NOOP]],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_STRING_ITER_NEXT, []],
  [SYNC_GEN_RETURN, []],
];

function matchesProbeList(
  value: object,
  probes: readonly BrandProbe[]
): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  const canCache = HOST_IS_PROXY !== undefined && !HOST_IS_PROXY(value);
  if (canCache && WEAK_SET_HAS_CACHE.call(CLEARED_PLAIN_OBJECTS, value)) {
    return false;
  }
  if (DOM_EXCEPTION_PROTO !== undefined && value === DOM_EXCEPTION_PROTO) {
    return true;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
          } catch {
            // ignore hostile constructor getter
          }
        }
        return true;
      }
    }
  } else {
    if (value instanceof Error) return true;
    if (matchesProbeList(value, FALLBACK_PROBES)) return true;
  }
  if (matchesProbeList(value, ALWAYS_PROBES)) return true;
  if (hasDomExceptionBrandSymbol(value)) return true;
  if (
    Object.getOwnPropertySymbols(value).length > 0 &&
    matchesProbeList(value, SYMBOL_GUARDED_PROBES)
  ) {
    return true;
  }
  if (canCache) {
    WEAK_SET_ADD_CACHE.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function extraKeys(
  value: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  try {
    return Reflect.ownKeys(value).some(
      (key) => typeof key !== 'string' || !keys.includes(key)
    );
  } catch {
    return true;
  }
}

type BuildIdentitySnapshot = {
  format: 'ceg-build-1';
  identity: {
    semanticRoot: string;
    sidecarDigest: string;
    image: {
      knowledgeRoot: string;
      stateRoot: string;
      objectRoot: string;
      commitDigest: string;
    };
  };
};

function interpretBuild(
  value: unknown
):
  | { ok: true; value: BuildIdentitySnapshot }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isPlain(value)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'build',
          'Build record format must be ceg-build-1.'
        ),
      ],
    };
  }
  const format = own(value, 'format');
  if (format !== 'ceg-build-1') {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'build',
          'Build record format must be ceg-build-1.'
        ),
      ],
    };
  }
  const identity = own(value, 'identity');
  if (!isPlain(identity)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'build.identity',
          'Build record identity is missing or incomplete.'
        ),
      ],
    };
  }
  const semanticRoot = own(identity, 'semanticRoot');
  const sidecarDigest = own(identity, 'sidecarDigest');
  const image = own(identity, 'image');
  if (
    typeof semanticRoot !== 'string' ||
    typeof sidecarDigest !== 'string' ||
    !isPlain(image)
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'build.identity',
          'Build record identity is missing or incomplete.'
        ),
      ],
    };
  }
  const knowledgeRoot = own(image, 'knowledgeRoot');
  const stateRoot = own(image, 'stateRoot');
  const objectRoot = own(image, 'objectRoot');
  const commitDigest = own(image, 'commitDigest');
  if (
    !isDigest(knowledgeRoot) ||
    !isDigest(stateRoot) ||
    !isDigest(objectRoot) ||
    !isDigest(commitDigest)
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'build.identity',
          'Build record identity is missing or incomplete.'
        ),
      ],
    };
  }
  return {
    ok: true,
    value: {
      format: 'ceg-build-1',
      identity: {
        semanticRoot,
        sidecarDigest,
        image: {
          knowledgeRoot,
          stateRoot,
          objectRoot,
          commitDigest,
        },
      },
    },
  };
}
