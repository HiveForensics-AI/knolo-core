import {
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from '../knowledge_image_v5.js';
import { EXCERPT_DOMAIN, EXCERPT_FORMAT, EXCERPT_MAX_OBJECTS, OBJECT_KINDS } from './constants.js';
import {
  asBytes,
  compareUtf16,
  exactKeys,
  isRecord,
  requireDigest,
  rooted,
} from './codec.js';
import { CompositionError } from './errors.js';

export type ExcerptObject = { id: Digest; kind: KnowledgeObjectV1['kind'] };

export type ExcerptRecord = {
  format: typeof EXCERPT_FORMAT;
  version: 1;
  excerptRoot: Digest;
  parent: { stateRoot: Digest; objectRoot: Digest; commitDigest: Digest };
  inclusion: 'included' | 'digest-bound';
  objects: ExcerptObject[];
};

export type ExcerptVerification =
  | { ok: true; excerptRoot: Digest; inclusion: ExcerptRecord['inclusion'] }
  | { ok: false; code: CompositionError['code']; path?: string };

const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  try {
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function safeErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error) return error.message;
    if (ERROR_IS_ERROR?.(error)) {
      const message = (error as { message?: unknown }).message;
      if (typeof message === 'string') return message;
    }
  } catch {
    // fall through
  }
  try {
    return String(error);
  } catch {
    return 'Invalid excerpt image.';
  }
}

export function createBoundedExcerpt(input: { image: Uint8Array | KnowledgeImageV5; objectIds: string[] }): { excerpt: ExcerptRecord; excerptRoot: Digest } {
  if (!isPlainRecord(input)) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt input must be an object.');
  }
  const image = mounted(ownField(input, 'image') as Uint8Array | KnowledgeImageV5);
  const rawObjectIds = ownField(input, 'objectIds');
  if (!Array.isArray(rawObjectIds)) {
    throw new CompositionError('EXCERPT_INVALID', `An excerpt contains 1–${EXCERPT_MAX_OBJECTS} objects.`, 'objects');
  }
  const idCount = rawObjectIds.length;
  if (!Number.isInteger(idCount) || idCount === 0 || idCount > EXCERPT_MAX_OBJECTS) {
    throw new CompositionError('EXCERPT_INVALID', `An excerpt contains 1–${EXCERPT_MAX_OBJECTS} objects.`, 'objects');
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < idCount; index += 1) {
    if (!hasOwn(rawObjectIds, index)) {
      throw new CompositionError('EXCERPT_INVALID', 'Excerpt object ids must not be sparse.', `objects[${index}]`);
    }
    const id = rawObjectIds[index];
    if (typeof id !== 'string' || id.length === 0) {
      throw new CompositionError('EXCERPT_INVALID', 'Excerpt object id must be a non-empty string.', `objects[${index}]`);
    }
    if (seen.has(id)) {
      throw new CompositionError('EXCERPT_INVALID', 'Excerpt object ids must be unique.', 'objects');
    }
    seen.add(id);
    ids.push(id);
  }
  const objects: ExcerptObject[] = ids.map((id) => {
    const object = image.objects.find((item) => item.id === id);
    if (!object || !OBJECT_KINDS.includes(object.kind)) {
      throw new CompositionError('EXCERPT_NOT_INCLUDED', `Object ${id} is not in the parent image.`, id);
    }
    return { id: object.id, kind: object.kind };
  });
  objects.sort((left, right) => compareUtf16(left.id, right.id));
  const excerpt = finish({
    parent: { stateRoot: image.stateRoot, objectRoot: image.commit.objectRoot, commitDigest: image.commitDigest },
    inclusion: 'included',
    objects,
  });
  return { excerpt, excerptRoot: excerpt.excerptRoot };
}

export function verifyBoundedExcerpt(excerpt: unknown, options: { imageBytes?: Uint8Array; image?: KnowledgeImageV5 } = {}): ExcerptVerification {
  try {
    const parsed = parseExcerpt(excerpt);
    if (excerptRootOf(parsed) !== parsed.excerptRoot) {
      return { ok: false, code: 'EXCERPT_INCLUSION_MISMATCH', path: 'excerptRoot' };
    }
    if (!isPlainRecord(options)) {
      return { ok: false, code: 'EXCERPT_INVALID', path: 'options' };
    }
    const rawImage = ownField(options, 'image');
    const rawImageBytes = ownField(options, 'imageBytes');
    const hasImage = rawImage !== undefined;
    const hasImageBytes = rawImageBytes !== undefined;
    let image: KnowledgeImageV5 | undefined;
    if (hasImage && hasImageBytes) {
      const fromImage = mounted(rawImage as KnowledgeImageV5);
      const fromBytes = mountedBytes(rawImageBytes, 'imageBytes');
      if (
        fromImage.stateRoot !== fromBytes.stateRoot ||
        fromImage.commitDigest !== fromBytes.commitDigest ||
        fromImage.commit.objectRoot !== fromBytes.commit.objectRoot
      ) {
        return { ok: false, code: 'EXCERPT_INCLUSION_MISMATCH', path: 'parent' };
      }
      image = fromBytes;
    } else if (hasImage) {
      image = mounted(rawImage as KnowledgeImageV5);
    } else if (hasImageBytes) {
      image = mountedBytes(rawImageBytes, 'imageBytes');
    }
    if (!image) {
      if (parsed.inclusion === 'included') return { ok: false, code: 'EXCERPT_PARENT_MISSING', path: 'parent' };
      return { ok: true, excerptRoot: parsed.excerptRoot, inclusion: parsed.inclusion };
    }
    if (image.stateRoot !== parsed.parent.stateRoot || image.commit.objectRoot !== parsed.parent.objectRoot || image.commitDigest !== parsed.parent.commitDigest) {
      return { ok: false, code: 'EXCERPT_INCLUSION_MISMATCH', path: 'parent' };
    }
    for (const object of parsed.objects) {
      const found = image.objects.find((item) => item.id === object.id);
      if (!found || found.kind !== object.kind) return { ok: false, code: 'EXCERPT_NOT_INCLUDED', path: object.id };
    }
    if (parsed.inclusion === 'digest-bound') return { ok: false, code: 'EXCERPT_INCLUSION_MISMATCH', path: 'inclusion' };
    return { ok: true, excerptRoot: parsed.excerptRoot, inclusion: 'included' };
  } catch (error) {
    if (error instanceof CompositionError) return { ok: false, code: error.code, ...(error.path ? { path: error.path } : {}) };
    return { ok: false, code: 'EXCERPT_INVALID' };
  }
}

export function parseExcerpt(value: unknown): ExcerptRecord {
  if (!isPlainRecord(value)) throw new CompositionError('EXCERPT_INVALID', 'Excerpt must be an object.');
  exactKeys(value, ['format', 'version', 'excerptRoot', 'parent', 'inclusion', 'objects'], 'excerpt', 'EXCERPT_INVALID');
  const format = ownField(value, 'format');
  const version = ownField(value, 'version');
  if (format !== EXCERPT_FORMAT || version !== 1) {
    throw new CompositionError('COMPOSITION_UNSUPPORTED', 'Unsupported excerpt format.', 'format');
  }
  const inclusion = ownField(value, 'inclusion');
  if (inclusion !== 'included' && inclusion !== 'digest-bound') {
    throw new CompositionError('EXCERPT_INVALID', 'inclusion must be included or digest-bound.', 'inclusion');
  }
  const rawParent = ownField(value, 'parent');
  if (!isPlainRecord(rawParent)) throw new CompositionError('EXCERPT_INVALID', 'Excerpt parent must be an object.', 'parent');
  exactKeys(rawParent, ['stateRoot', 'objectRoot', 'commitDigest'], 'parent', 'EXCERPT_INVALID');
  const parent = {
    stateRoot: requireDigest(ownField(rawParent, 'stateRoot'), 'parent.stateRoot', 'EXCERPT_INVALID'),
    objectRoot: requireDigest(ownField(rawParent, 'objectRoot'), 'parent.objectRoot', 'EXCERPT_INVALID'),
    commitDigest: requireDigest(ownField(rawParent, 'commitDigest'), 'parent.commitDigest', 'EXCERPT_INVALID'),
  };
  const rawObjects = ownField(value, 'objects');
  if (!Array.isArray(rawObjects)) {
    throw new CompositionError('EXCERPT_INVALID', `An excerpt contains 1–${EXCERPT_MAX_OBJECTS} objects.`, 'objects');
  }
  const objectCount = rawObjects.length;
  if (!Number.isInteger(objectCount) || objectCount === 0 || objectCount > EXCERPT_MAX_OBJECTS) {
    throw new CompositionError('EXCERPT_INVALID', `An excerpt contains 1–${EXCERPT_MAX_OBJECTS} objects.`, 'objects');
  }
  const objects: ExcerptObject[] = [];
  for (let index = 0; index < objectCount; index += 1) {
    if (!hasOwn(rawObjects, index)) {
      throw new CompositionError('EXCERPT_INVALID', 'Excerpt objects must not be sparse.', `objects[${index}]`);
    }
    objects.push(parseObject(rawObjects[index], index));
  }
  const sorted = [...objects].sort((left, right) => compareUtf16(left.id, right.id));
  if (objects.some((object, index) => object.id !== sorted[index].id)) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt objects must be sorted by id.', 'objects');
  }
  if (new Set(objects.map((object) => object.id)).size !== objects.length) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt object ids must be unique.', 'objects');
  }
  return {
    format: EXCERPT_FORMAT,
    version: 1,
    excerptRoot: requireDigest(ownField(value, 'excerptRoot'), 'excerptRoot', 'EXCERPT_INVALID'),
    parent,
    inclusion,
    objects,
  };
}

function parseObject(value: unknown, index: number): ExcerptObject {
  if (!isPlainRecord(value)) throw new CompositionError('EXCERPT_INVALID', 'Excerpt object must be an object.', `objects[${index}]`);
  exactKeys(value, ['id', 'kind'], `objects[${index}]`, 'EXCERPT_INVALID');
  const kind = ownField(value, 'kind');
  if (typeof kind !== 'string' || !OBJECT_KINDS.includes(kind as ExcerptObject['kind'])) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt object kind is invalid.', `objects[${index}].kind`);
  }
  return { id: requireDigest(ownField(value, 'id'), `objects[${index}].id`, 'EXCERPT_INVALID'), kind: kind as ExcerptObject['kind'] };
}

function finish(parts: Omit<ExcerptRecord, 'format' | 'version' | 'excerptRoot'>): ExcerptRecord {
  const excerptRoot = rooted(EXCERPT_DOMAIN, excerptBody(parts));
  return { format: EXCERPT_FORMAT, version: 1, excerptRoot, ...parts };
}

function excerptRootOf(excerpt: ExcerptRecord): Digest {
  return rooted(EXCERPT_DOMAIN, excerptBody(excerpt));
}

function excerptBody(excerpt: Pick<ExcerptRecord, 'parent' | 'inclusion' | 'objects'>): CborValue {
  return {
    version: 1,
    format: EXCERPT_FORMAT,
    parent: excerpt.parent,
    inclusion: excerpt.inclusion,
    objects: excerpt.objects.map((object) => ({ id: object.id, kind: object.kind })),
  } as unknown as CborValue;
}

function mountedBytes(bytes: unknown, fieldPath: string): KnowledgeImageV5 {
  let snapshot: Uint8Array;
  try {
    snapshot = asBytes(bytes, fieldPath);
  } catch {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt image bytes must be a non-detached Uint8Array.', fieldPath);
  }
  try {
    return mountKnowledgeImageV5(snapshot);
  } catch (error) {
    throw new CompositionError('EXCERPT_INVALID', safeErrorMessage(error), fieldPath, error);
  }
}

function mounted(image: Uint8Array | KnowledgeImageV5): KnowledgeImageV5 {
  if (ArrayBuffer.isView(image)) {
    return mountedBytes(image, 'image');
  }
  if (!isPlainRecord(image)) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt image must be V5 bytes or a mounted image.', 'image');
  }
  const bytes = ownField(image, 'bytes');
  const claimedStateRoot = ownField(image, 'stateRoot');
  if (typeof claimedStateRoot !== 'string') {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt image must be V5 bytes or a mounted image.', 'image');
  }
  const verified = mountedBytes(bytes, 'image');
  if (claimedStateRoot !== verified.stateRoot) {
    throw new CompositionError('EXCERPT_INVALID', 'Mounted image stateRoot does not match its V5 bytes.', 'image');
  }
  const claimedCommitDigest = ownField(image, 'commitDigest');
  if (claimedCommitDigest !== undefined && claimedCommitDigest !== verified.commitDigest) {
    throw new CompositionError('EXCERPT_INVALID', 'Mounted image commitDigest does not match its V5 bytes.', 'image');
  }
  const claimedCommit = ownField(image, 'commit');
  if (claimedCommit !== undefined) {
    if (!isPlainRecord(claimedCommit) || ownField(claimedCommit, 'objectRoot') !== verified.commit.objectRoot) {
      throw new CompositionError('EXCERPT_INVALID', 'Mounted image commit does not match its V5 bytes.', 'image');
    }
  }
  const claimedObjects = ownField(image, 'objects');
  if (claimedObjects !== undefined) {
    if (!Array.isArray(claimedObjects) || claimedObjects.length !== verified.objects.length) {
      throw new CompositionError('EXCERPT_INVALID', 'Mounted image objects do not match its V5 bytes.', 'image');
    }
    for (let i = 0; i < verified.objects.length; i += 1) {
      if (!hasOwn(claimedObjects, i)) {
        throw new CompositionError('EXCERPT_INVALID', 'Mounted image objects do not match its V5 bytes.', 'image');
      }
      const entry = claimedObjects[i];
      if (!isPlainRecord(entry) || ownField(entry, 'id') !== verified.objects[i].id || ownField(entry, 'kind') !== verified.objects[i].kind) {
        throw new CompositionError('EXCERPT_INVALID', 'Mounted image objects do not match its V5 bytes.', 'image');
      }
    }
  }
  return verified;
}
