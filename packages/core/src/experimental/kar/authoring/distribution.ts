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

export function hashBytes(bytes: Uint8Array): string {
  return `sha256-${sha256Hex(bytes)}`;
}

export function buildDistributionFiles(input: {
  image: Uint8Array;
  graphBytes: Uint8Array;
  graph: unknown;
}): { ok: true; manifest: KarDistributionManifest; files: Record<string, Uint8Array> } | { ok: false; diagnostics: CegDiagnostic[] } {
  const opened = openEvidenceCatalog(input.image);
  if (!opened.ok) return opened;
  const sidecar = validateKarSidecar(input.graph);
  if (!sidecar.ok) {
    return { ok: false, diagnostics: sidecar.errors.map((error) => diagnostic('error', error.code, error.path, error.message)) };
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
      sha256: hashBytes(input.image),
    },
    kar: {
      file: 'knowledge.kar.json',
      semanticRoot,
      sha256: hashBytes(input.graphBytes),
    },
  };
  const encoder = new TextEncoder();
  return {
    ok: true,
    manifest,
    files: {
      'knowledge.knolo': input.image,
      'knowledge.kar.json': input.graphBytes,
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
  const manifest = interpretManifest(input.manifest);
  if (!manifest.ok) return manifest;
  if (hashBytes(input.image) !== manifest.value.image.sha256) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'image.sha256', 'Image bytes do not match the distribution manifest.')] };
  }
  if (input.graphBytes && hashBytes(input.graphBytes) !== manifest.value.kar.sha256) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_MANIFEST_MISMATCH', 'kar.sha256', 'CEG bytes do not match the distribution manifest.')] };
  }
  try {
    const session = createKarSession({ image: input.image, graph: input.graph });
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
  const opened = openEvidenceCatalog(input.image);
  if (!opened.ok) return opened;
  const sidecar = validateKarSidecar(input.graph);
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
  const unresolved = sidecar.value.graph.bindings.some((binding) => !opened.catalog.objects.some((object) => object.id === binding.evidenceId));
  if (unresolved) {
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
  const fresh = checkCegFreshness(input);
  if (!fresh.ok) return fresh;
  const build = interpretBuild(input.build);
  if (!build.ok) return build;
  const sidecar = validateKarSidecar(input.graph);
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
