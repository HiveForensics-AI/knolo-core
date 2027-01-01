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
import type { CegBuildRecord } from './compile.js';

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
  Symbol.toStringTag,
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer',
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset',
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength',
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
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
    if (Reflect.apply(TYPED_ARRAY_TAG_GETTER, raw, []) !== 'Uint8Array') return null;
    const buffer = Reflect.apply(TYPED_ARRAY_BUFFER_GETTER, raw, []) as ArrayBufferLike;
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
        const backingLen = Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH_GETTER, buffer, []);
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
          const sharedLen = Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, buffer, []);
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

function safeReadOwn(input: unknown, key: string): { ok: true; value: unknown } | { ok: false } {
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
}): { ok: true; manifest: KarDistributionManifest; files: Record<string, Uint8Array> } | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphBytesField = safeReadOwn(input, 'graphBytes');
  const graphField = safeReadOwn(input, 'graph');
  if (!imageField.ok || !graphBytesField.ok || !graphField.ok) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', '', 'Distribution input must be a plain object.')] };
  }
  const imageBytes = copyIntrinsicUint8Array(imageField.value);
  if (!imageBytes) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'image', 'Distribution image must be a non-detached Uint8Array.')] };
  }
  const graphBytes = copyIntrinsicUint8Array(graphBytesField.value);
  if (!graphBytes) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'graphBytes', 'Distribution graphBytes must be a non-detached Uint8Array.')] };
  }
  const opened = openEvidenceCatalog(imageBytes);
  if (!opened.ok) return opened;
  const sidecar = validateKarSidecar(graphField.value);
  if (!sidecar.ok) {
    return { ok: false, diagnostics: sidecar.errors.map((error) => diagnostic('error', error.code, error.path, error.message)) };
  }
  const mismatch = bindingMismatch(sidecar.value, opened.catalog);
  if (mismatch) return { ok: false, diagnostics: [mismatch] };
  if (hasUnresolvedBinding(sidecar.value, opened.catalog.objects)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_EVIDENCE_NOT_FOUND', 'bindings', 'A binding names evidence that is not in this image.')] };
  }
  const bytesMismatch = verifyGraphBytesMatchSidecar(graphBytes, sidecar.value);
  if (bytesMismatch) return { ok: false, diagnostics: [bytesMismatch] };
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
}): { ok: true; semanticRoot: string; manifest: KarDistributionManifest } | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphField = safeReadOwn(input, 'graph');
  const manifestField = safeReadOwn(input, 'manifest');
  const graphBytesField = safeReadOwn(input, 'graphBytes');
  if (!imageField.ok || !graphField.ok || !manifestField.ok || !graphBytesField.ok) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', '', 'Bundle input must be a plain object.')] };
  }
  const manifest = interpretManifest(manifestField.value);
  if (!manifest.ok) return manifest;
  const imageBytes = copyIntrinsicUint8Array(imageField.value);
  if (!imageBytes) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'image', 'Bundle image must be a non-detached Uint8Array.')] };
  }
  if (`sha256-${sha256Hex(imageBytes)}` !== manifest.value.image.sha256) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'image.sha256', 'Image bytes do not match the distribution manifest.')] };
  }
  let graphInput: unknown = graphField.value;
  let graphBytesCopy: Uint8Array | null = null;
  let validatedSidecar: KarSidecarV1 | null = null;
  if (graphBytesField.value !== undefined) {
    graphBytesCopy = copyIntrinsicUint8Array(graphBytesField.value);
    if (!graphBytesCopy || `sha256-${sha256Hex(graphBytesCopy)}` !== manifest.value.kar.sha256) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'kar.sha256', 'CEG bytes do not match the distribution manifest.')] };
    }
    const sidecar = validateKarSidecar(graphField.value);
    if (sidecar.ok) {
      const bytesMismatch = verifyGraphBytesMatchSidecar(graphBytesCopy, sidecar.value);
      if (bytesMismatch) return { ok: false, diagnostics: [bytesMismatch] };
      validatedSidecar = sidecar.value;
      graphInput = sidecar.value;
    }
  }
  try {
    const session = createKarSession({ image: imageBytes, graph: graphInput });
    if (graphBytesCopy && !validatedSidecar) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'graphBytes', 'CEG bytes do not match the supplied KAR sidecar.')] };
    }
    if (session.image.stateRoot !== manifest.value.image.stateRoot
      || session.image.objectRoot !== manifest.value.image.objectRoot
      || session.image.commitDigest !== manifest.value.image.commitDigest
      || session.image.knowledgeRoot !== manifest.value.image.knowledgeRoot
      || session.roots.semanticRoot !== manifest.value.kar.semanticRoot) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'manifest', 'Manifest roots do not match the mounted image and CEG.')] };
    }
    return { ok: true, semanticRoot: session.roots.semanticRoot, manifest: manifest.value };
  } catch (error) {
    if (error instanceof KarError) {
      const stale = error.code === 'KAR_GRAPH_NOT_BOUND';
      return {
        ok: false,
        diagnostics: [diagnostic(
          'error',
          stale ? 'CEG_STALE_IMAGE' : error.code,
          'graph',
          stale ? 'CEG was compiled against a different image state. Recompile from the CEG Source.' : error.message,
        )],
      };
    }
    throw error;
  }
}

export function checkCegFreshness(input: { image: KarImageInput; graph: unknown }): { ok: true; semanticRoot: string } | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphField = safeReadOwn(input, 'graph');
  if (!imageField.ok || !graphField.ok) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_IMAGE_MISMATCH', '', 'Freshness input must be a plain object.')] };
  }
  const opened = openEvidenceCatalog(imageField.value as KarImageInput);
  if (!opened.ok) return opened;
  const sidecar = validateKarSidecar(graphField.value);
  if (!sidecar.ok) {
    return { ok: false, diagnostics: sidecar.errors.map((error) => diagnostic('error', error.code, error.path, error.message)) };
  }
  const mismatch = bindingMismatch(sidecar.value, opened.catalog);
  if (mismatch) {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_STALE_IMAGE', mismatch.path, 'CEG was compiled against a different image state. Recompile from the CEG Source.')],
    };
  }
  if (hasUnresolvedBinding(sidecar.value, opened.catalog.objects)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_EVIDENCE_NOT_FOUND', 'bindings', 'A binding names evidence that is not in this image.')] };
  }
  return { ok: true, semanticRoot: semanticRootOf(sidecar.value.graph) };
}

export function validateCegBuild(input: {
  image: KarImageInput;
  graph: unknown;
  build: unknown;
  graphBytes?: Uint8Array;
}): { ok: true; semanticRoot: string } | { ok: false; diagnostics: CegDiagnostic[] } {
  const imageField = safeReadOwn(input, 'image');
  const graphField = safeReadOwn(input, 'graph');
  const buildField = safeReadOwn(input, 'build');
  if (!imageField.ok || !graphField.ok || !buildField.ok) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_IMAGE_MISMATCH', '', 'Build validation input must be a plain object.')] };
  }
  const fresh = checkCegFreshness({
    image: imageField.value as KarImageInput,
    graph: graphField.value,
  });
  if (!fresh.ok) return fresh;
  const build = interpretBuild(buildField.value);
  if (!build.ok) return build;
  const sidecar = validateKarSidecar(graphField.value);
  if (!sidecar.ok) return { ok: false, diagnostics: sidecar.errors.map((error) => diagnostic('error', error.code, error.path, error.message)) };
  const diagnostics: CegDiagnostic[] = [];
  if (build.value.identity.semanticRoot !== fresh.semanticRoot) {
    diagnostics.push(diagnostic('error', 'CEG_IMAGE_MISMATCH', 'identity.semanticRoot', 'Build record semanticRoot does not match the graph.'));
  }
  if (build.value.identity.sidecarDigest !== digest(sidecar.value)) {
    diagnostics.push(diagnostic('error', 'CEG_IMAGE_MISMATCH', 'identity.sidecarDigest', 'Build record sidecar digest does not match the graph.'));
  }
  if (build.value.identity.image.knowledgeRoot !== sidecar.value.knowledgeRoot
    || build.value.identity.image.stateRoot !== sidecar.value.stateRoot
    || build.value.identity.image.objectRoot !== sidecar.value.objectRoot
    || build.value.identity.image.commitDigest !== sidecar.value.commitDigest) {
    diagnostics.push(diagnostic('error', 'CEG_IMAGE_MISMATCH', 'identity.image', 'Build record image identity does not match the sidecar.'));
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, semanticRoot: fresh.semanticRoot };
}

function bindingMismatch(
  sidecar: KarSidecarV1,
  catalog: { stateRoot: string; objectRoot: string; commitDigest: string; knowledgeRoot: string },
): CegDiagnostic | null {
  if (sidecar.stateRoot !== catalog.stateRoot || sidecar.objectRoot !== catalog.objectRoot || sidecar.commitDigest !== catalog.commitDigest) {
    return diagnostic('error', 'CEG_IMAGE_MISMATCH', 'stateRoot', 'Sidecar image roots do not match the mounted Knowledge Image.');
  }
  if (sidecar.knowledgeRoot !== catalog.knowledgeRoot || sidecar.graph.knowledgeRoot !== catalog.knowledgeRoot) {
    return diagnostic('error', 'CEG_IMAGE_MISMATCH', 'knowledgeRoot', 'Sidecar knowledgeRoot does not match the frozen KAR projection.');
  }
  return null;
}

function hasUnresolvedBinding(
  sidecar: KarSidecarV1,
  objects: readonly { id: string }[],
): boolean {
  const objectIds = new Set<string>();
  for (const object of objects) {
    objectIds.add(object.id);
  }
  return sidecar.graph.bindings.some((binding) => !objectIds.has(binding.evidenceId));
}

function verifyGraphBytesMatchSidecar(
  graphBytes: Uint8Array,
  sidecar: KarSidecarV1,
): CegDiagnostic | null {
  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(graphBytes);
  } catch {
    return diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'graphBytes', 'CEG bytes are not valid UTF-8.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    return diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'graphBytes', 'CEG bytes are not valid JSON.');
  }
  const parsedSidecar = validateKarSidecar(parsed);
  if (!parsedSidecar.ok) {
    return diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'graphBytes', 'CEG bytes do not decode to a valid KAR sidecar.');
  }
  if (digest(parsedSidecar.value) !== digest(sidecar)) {
    return diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'graphBytes', 'CEG bytes do not match the supplied KAR sidecar.');
  }
  return null;
}

const SHA256_DIGEST = /^sha256-[0-9a-f]{64}$/;

function interpretManifest(value: unknown): { ok: true; value: KarDistributionManifest } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isPlain(value)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', '', 'Distribution manifest must be an object.')] };
  }
  const format = own(value, 'format');
  const image = own(value, 'image');
  const kar = own(value, 'kar');
  if (format !== KAR_DISTRIBUTION_FORMAT || !isPlain(image) || !isPlain(kar)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'format', 'Manifest format must be kar-distribution-1.')] };
  }
  if (extraKeys(value, ['format', 'image', 'kar'])) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'manifest', 'Distribution manifest has an unknown field.')] };
  }
  if (extraKeys(image, ['file', 'stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot', 'sha256'])) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'image', 'Distribution image record has an unknown field.')] };
  }
  if (extraKeys(kar, ['file', 'semanticRoot', 'sha256'])) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'kar', 'Distribution CEG record has an unknown field.')] };
  }
  const imageFile = own(image, 'file');
  const stateRoot = own(image, 'stateRoot');
  const objectRoot = own(image, 'objectRoot');
  const commitDigest = own(image, 'commitDigest');
  const knowledgeRoot = own(image, 'knowledgeRoot');
  const imageSha256 = own(image, 'sha256');
  if (imageFile !== 'knowledge.knolo'
    || !isDigest(stateRoot)
    || !isDigest(objectRoot)
    || !isDigest(commitDigest)
    || !isDigest(knowledgeRoot)
    || !isDigest(imageSha256)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'image', 'Distribution image record is missing required fields or has invalid digests.')] };
  }
  const karFile = own(kar, 'file');
  const semanticRoot = own(kar, 'semanticRoot');
  const karSha256 = own(kar, 'sha256');
  if (karFile !== 'knowledge.kar.json'
    || !isDigest(semanticRoot)
    || !isDigest(karSha256)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'kar', 'Distribution CEG record is missing required fields or has invalid digests.')] };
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
    return Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;
  } catch {
    return undefined;
  }
}

function isDigest(value: unknown): value is string {
  return typeof value === 'string' && SHA256_DIGEST.test(value);
}

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;
const STRUCTURED_CLONE = typeof structuredClone === 'function' ? structuredClone : undefined;
const WEAK_PROBE: object = {};

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  // Error.isError is missing on Node 20 and Node 22. Check toString first and
  // only fall back to structuredClone when Symbol.toStringTag is present so we
  // do not invoke enumerable getters (e.g. sha256) on ordinary manifest objects.
  try {
    if (Object.prototype.toString.call(value) === '[object Error]') return true;
  } catch {
    return true;
  }
  if (
    ERROR_IS_ERROR ||
    !STRUCTURED_CLONE ||
    !Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)
  ) {
    return false;
  }
  try {
    return STRUCTURED_CLONE(value) instanceof Error;
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (hasErrorBrand(value)) return true;
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [REGEXP_SOURCE, ARRAY_BUFFER_BYTE_LENGTH, SHARED_ARRAY_BUFFER_BYTE_LENGTH]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function extraKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  try {
    return Reflect.ownKeys(value).some((key) => typeof key !== 'string' || !keys.includes(key));
  } catch {
    return true;
  }
}

function interpretBuild(value: unknown): { ok: true; value: CegBuildRecord } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (!isPlain(value) || value.format !== 'ceg-build-1') {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'build', 'Build record format must be ceg-build-1.')] };
  }
  const identity = value.identity;
  const image = isPlain(identity) ? identity.image : undefined;
  if (!isPlain(identity) || typeof identity.semanticRoot !== 'string' || typeof identity.sidecarDigest !== 'string'
    || !isPlain(image) || !isDigest(image.knowledgeRoot) || !isDigest(image.stateRoot) || !isDigest(image.objectRoot) || !isDigest(image.commitDigest)) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'build.identity', 'Build record identity is missing or incomplete.')] };
  }
  return { ok: true, value: value as CegBuildRecord };
}
