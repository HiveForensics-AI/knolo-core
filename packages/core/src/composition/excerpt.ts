import {
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from '../knowledge_image_v5.js';
import { EXCERPT_DOMAIN, EXCERPT_FORMAT, EXCERPT_MAX_OBJECTS, OBJECT_KINDS } from './constants.js';
import { compareUtf16, exactKeys, isRecord, requireDigest, rooted } from './codec.js';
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

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isUint8ArrayValue(value: unknown): boolean {
  if (!ArrayBuffer.isView(value)) return false;
  if (!TYPED_ARRAY_TAG) return value instanceof Uint8Array;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function toUint8ArrayView(value: unknown): Uint8Array | null {
  if (!isUint8ArrayValue(value)) return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike) : (value as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number) : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number) : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    return null;
  }
}

export function createBoundedExcerpt(input: { image: Uint8Array | KnowledgeImageV5; objectIds: string[] }): { excerpt: ExcerptRecord; excerptRoot: Digest } {
  if (!isRecord(input)) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt input must be an object.');
  }
  const image = mounted(ownField(input, 'image') as Uint8Array | KnowledgeImageV5);
  const rawObjectIds = ownField(input, 'objectIds');
  if (!Array.isArray(rawObjectIds) || rawObjectIds.length === 0 || rawObjectIds.length > EXCERPT_MAX_OBJECTS) {
    throw new CompositionError('EXCERPT_INVALID', `An excerpt contains 1–${EXCERPT_MAX_OBJECTS} objects.`, 'objects');
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < rawObjectIds.length; index += 1) {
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
  const objectsById = new Map(image.objects.map((item) => [item.id, item]));
  const objects: ExcerptObject[] = ids.map((id) => {
    const object = objectsById.get(id);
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
    if (!isRecord(options)) {
      return { ok: false, code: 'EXCERPT_INVALID', path: 'options' };
    }
    const hasImage = hasOwn(options, 'image') && options.image !== undefined;
    const hasImageBytes = hasOwn(options, 'imageBytes') && options.imageBytes !== undefined;
    let image: KnowledgeImageV5 | undefined;
    if (hasImage && hasImageBytes) {
      const fromImage = mounted(options.image as KnowledgeImageV5);
      const fromBytes = mountedBytes(options.imageBytes, 'imageBytes');
      if (
        fromImage.stateRoot !== fromBytes.stateRoot ||
        fromImage.commitDigest !== fromBytes.commitDigest ||
        fromImage.commit.objectRoot !== fromBytes.commit.objectRoot
      ) {
        return { ok: false, code: 'EXCERPT_INCLUSION_MISMATCH', path: 'parent' };
      }
      image = fromBytes;
    } else if (hasImage) {
      image = mounted(options.image as KnowledgeImageV5);
    } else if (hasImageBytes) {
      image = mountedBytes(options.imageBytes, 'imageBytes');
    }
    if (!image) {
      if (parsed.inclusion === 'included') return { ok: false, code: 'EXCERPT_PARENT_MISSING', path: 'parent' };
      return { ok: true, excerptRoot: parsed.excerptRoot, inclusion: parsed.inclusion };
    }
    if (image.stateRoot !== parsed.parent.stateRoot || image.commit.objectRoot !== parsed.parent.objectRoot || image.commitDigest !== parsed.parent.commitDigest) {
      return { ok: false, code: 'EXCERPT_INCLUSION_MISMATCH', path: 'parent' };
    }
    const objectsById = new Map(image.objects.map((item) => [item.id, item]));
    for (const object of parsed.objects) {
      const found = objectsById.get(object.id);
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
  if (!isRecord(value)) throw new CompositionError('EXCERPT_INVALID', 'Excerpt must be an object.');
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
  if (!isRecord(rawParent)) throw new CompositionError('EXCERPT_INVALID', 'Excerpt parent must be an object.', 'parent');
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
  if (!isRecord(value)) throw new CompositionError('EXCERPT_INVALID', 'Excerpt object must be an object.', `objects[${index}]`);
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
  const view = toUint8ArrayView(bytes);
  if (!view) {
    throw new CompositionError('EXCERPT_INVALID', 'Excerpt image bytes must be a non-detached Uint8Array.', fieldPath);
  }
  try {
    return mountKnowledgeImageV5(view);
  } catch (error) {
    throw new CompositionError('EXCERPT_INVALID', error instanceof Error ? error.message : String(error), fieldPath, error);
  }
}

function mounted(image: Uint8Array | KnowledgeImageV5): KnowledgeImageV5 {
  if (isUint8ArrayValue(image)) {
    return mountedBytes(image, 'image');
  }
  if (!isRecord(image)) {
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
    if (!isRecord(claimedCommit) || ownField(claimedCommit, 'objectRoot') !== verified.commit.objectRoot) {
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
      if (!isRecord(entry) || ownField(entry, 'id') !== verified.objects[i].id || ownField(entry, 'kind') !== verified.objects[i].kind) {
        throw new CompositionError('EXCERPT_INVALID', 'Mounted image objects do not match its V5 bytes.', 'image');
      }
    }
  }
  return verified;
}
