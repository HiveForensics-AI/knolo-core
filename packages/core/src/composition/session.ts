import { createKarSession, evaluateKar } from '../experimental/kar/session.js';
import { KarError, type KarEvaluation } from '../experimental/kar/types.js';
import type { KnowledgePolicyV1, Digest } from '../knowledge_image_v5.js';
import { evaluateKnowledgeQueryPolicyV5 } from '../knowledge_policy_v5.js';
import {
  queryKnowledgeImageV5,
  type KnowledgeQueryHitV1,
} from '../knowledge_query_v5.js';
import { mountPackFromBuffer } from '../pack.runtime.js';
import { query, type Hit } from '../query.js';
import { CompositionError } from './errors.js';
import {
  parseCompositionRecord,
  verifyCompositionRecord,
  type Availability,
  type CompositionHost,
  type CompositionRecord,
  type CompositionVerifyOptions,
  type KarBinding,
  type MemberKind,
  type MemberMaterial,
} from './record.js';

export type ComposedMemberView = {
  alias: string;
  kind: MemberKind;
  status: 'material' | 'digest-bound';
};

export type ComposedSession = {
  compositionRoot: Digest;
  host: CompositionHost;
  hostBytes?: Uint8Array;
  availability: Availability;
  record: CompositionRecord;
  members: ComposedMemberView[];
  material: Record<string, MemberMaterial>;
};

export type ComposedQueryMemberResult = {
  alias: string;
  kind: MemberKind;
  status: 'queried' | 'not-queryable';
  planRoot?: Digest;
  resultRoot?: Digest;
  hits?: KnowledgeQueryHitV1[] | Hit[];
  authorizationRoot?: Digest;
};

export type ComposedQueryResult = {
  compositionRoot: Digest;
  results: ComposedQueryMemberResult[];
};

export type ComposedQueryInput = {
  eql?: string;
  question?: string;
  principal?: string;
  policy?: KnowledgePolicyV1;
  requirePolicy?: boolean;
  requireQueryable?: boolean;
};

export function karCompositionBinder(
  image: Uint8Array,
  graph: Uint8Array
): KarBinding {
  const imageBytes = copyNonDetachedBytes(image);
  const graphBytes = copyNonDetachedBytes(graph);
  if (!imageBytes || !graphBytes) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR image and graph must be non-detached Uint8Array values.',
      'graph'
    );
  }
  let session: ReturnType<typeof createKarSession>;
  try {
    session = createKarSession({
      image: imageBytes,
      graph: parseGraph(graphBytes, 'graph'),
    });
  } catch (error) {
    if (error instanceof CompositionError) throw error;
    if (error instanceof KarError)
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        error.message,
        'graph',
        error
      );
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      error instanceof Error ? error.message : String(error),
      'graph',
      error
    );
  }
  const roots = session.roots;
  if (!roots.stateRoot || !roots.objectRoot || !roots.commitDigest) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR session is missing V5 image roots.',
      'graph'
    );
  }
  return {
    knowledgeRoot: roots.knowledgeRoot as Digest,
    semanticRoot: roots.semanticRoot as Digest,
    stateRoot: roots.stateRoot as Digest,
    objectRoot: roots.objectRoot as Digest,
    commitDigest: roots.commitDigest as Digest,
  };
}

export function openComposedSession(
  record: unknown,
  material: CompositionVerifyOptions = {}
): ComposedSession {
  const snapMaterial = snapshotVerifyOptions(material);
  let parsed: CompositionRecord;
  try {
    parsed = parseCompositionRecord(record);
  } catch (error) {
    if (error instanceof CompositionError) throw error;
    throw new CompositionError(
      'COMPOSITION_INVALID',
      error instanceof Error ? error.message : String(error),
      undefined,
      error
    );
  }
  const verified = verifyCompositionRecord(parsed, snapMaterial);
  if (!verified.ok) {
    throw new CompositionError(
      verified.code,
      `Composition did not verify: ${verified.code}.`,
      verified.path
    );
  }
  const statusByAlias = new Map(
    verified.members.map((member) => [member.alias, member.status])
  );
  return {
    compositionRoot: parsed.compositionRoot,
    host: parsed.host,
    ...(snapMaterial.hostBytes ? { hostBytes: snapMaterial.hostBytes } : {}),
    availability: parsed.availability,
    record: parsed,
    members: parsed.members.map((member) => ({
      alias: member.alias,
      kind: member.kind,
      status: statusByAlias.get(member.alias) ?? 'digest-bound',
    })),
    material:
      snapMaterial.members ??
      (Object.create(null) as Record<string, MemberMaterial>),
  };
}

export function queryComposedSession(
  session: ComposedSession,
  input: ComposedQueryInput
): ComposedQueryResult {
  if (!isPlainObject(session)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const record = ownField(session, 'record');
  const rawMembers = isPlainObject(record)
    ? ownField(record, 'members')
    : undefined;
  if (!isPlainObject(record) || !Array.isArray(rawMembers)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const compositionRoot = ownField(session, 'compositionRoot') as Digest;
  const material = ownField(session, 'material') as
    Record<string, MemberMaterial> | undefined;
  const membersLen = rawMembers.length;
  const members: Array<{ alias: string; kind: MemberKind }> = [];
  for (let i = 0; i < membersLen; i += 1) {
    if (!hasOwn(rawMembers, i)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composed session is malformed.',
        'session'
      );
    }
    const item = rawMembers[i];
    if (!isPlainObject(item)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composed session is malformed.',
        'session'
      );
    }
    members.push({
      alias: ownField(item, 'alias') as string,
      kind: ownField(item, 'kind') as MemberKind,
    });
  }
  if (rawMembers.length !== membersLen) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  if (!isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'A composed query input must be an object.',
      'query'
    );
  }
  const rawEql = ownField(input, 'eql');
  const rawQuestion = ownField(input, 'question');
  const rawPrincipal = ownField(input, 'principal');
  const rawPolicy = ownField(input, 'policy');
  const rawRequirePolicy = ownField(input, 'requirePolicy');
  const rawRequireQueryable = ownField(input, 'requireQueryable');
  if (rawEql !== undefined && (typeof rawEql !== 'string' || !rawEql.trim())) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query eql must be a non-empty string.',
      'query'
    );
  }
  if (
    rawQuestion !== undefined &&
    (typeof rawQuestion !== 'string' || !rawQuestion.trim())
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query question must be a non-empty string.',
      'query'
    );
  }
  if (rawRequirePolicy !== undefined && typeof rawRequirePolicy !== 'boolean') {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query requirePolicy must be a boolean.',
      'query'
    );
  }
  if (
    rawRequireQueryable !== undefined &&
    typeof rawRequireQueryable !== 'boolean'
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query requireQueryable must be a boolean.',
      'query'
    );
  }
  if (
    rawPrincipal !== undefined &&
    (typeof rawPrincipal !== 'string' || !rawPrincipal.trim())
  ) {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'Composed query principal must be a non-empty string.',
      'query'
    );
  }
  const eql =
    typeof rawEql === 'string' && rawEql.length > 0 ? rawEql : undefined;
  const question =
    typeof rawQuestion === 'string' && rawQuestion.length > 0
      ? rawQuestion
      : undefined;
  if (!eql && !question) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'A composed query needs eql or question.',
      'query'
    );
  }
  const snapInput: ComposedQueryInput = {
    ...(eql !== undefined ? { eql } : {}),
    ...(question !== undefined ? { question } : {}),
    ...(rawPrincipal !== undefined ? { principal: rawPrincipal } : {}),
    ...(rawPolicy !== undefined
      ? { policy: rawPolicy as KnowledgePolicyV1 }
      : {}),
    ...(rawRequirePolicy !== undefined
      ? { requirePolicy: rawRequirePolicy }
      : {}),
    ...(rawRequireQueryable !== undefined
      ? { requireQueryable: rawRequireQueryable }
      : {}),
  };
  const results: ComposedQueryMemberResult[] = [];
  for (const member of members) {
    results.push(
      queryMember(material, member.alias, member.kind, eql, question, snapInput)
    );
  }
  return { compositionRoot, results };
}

export function evaluateComposedKar(
  session: ComposedSession,
  input: { alias: string; proposition: string; plan: unknown }
): { compositionRoot: Digest; alias: string; evaluation: KarEvaluation } {
  if (!isPlainObject(session)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const record = ownField(session, 'record');
  const rawMembers = isPlainObject(record)
    ? ownField(record, 'members')
    : undefined;
  if (!isPlainObject(record) || !Array.isArray(rawMembers)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const compositionRoot = ownField(session, 'compositionRoot') as Digest;
  const material = ownField(session, 'material') as
    Record<string, MemberMaterial> | undefined;
  const rawHostBytes = ownField(session, 'hostBytes');
  if (!isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'KAR evaluation input must be an object.',
      'kar'
    );
  }
  const alias = ownField(input, 'alias');
  const proposition = ownField(input, 'proposition');
  const plan = ownField(input, 'plan');
  if (typeof alias !== 'string' || !alias) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'Alias is not a KAR sidecar.',
      ''
    );
  }
  if (typeof proposition !== 'string' || !proposition.trim()) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'KAR proposition must be a non-empty string.',
      alias
    );
  }
  let matchedMember:
    { alias: string; kind: unknown; bindsTo: unknown } | undefined;
  for (let i = 0; i < rawMembers.length; i += 1) {
    if (!hasOwn(rawMembers, i)) continue;
    const item = rawMembers[i];
    if (!isPlainObject(item)) continue;
    const itemAlias = ownField(item, 'alias');
    if (itemAlias === alias) {
      matchedMember = {
        alias: itemAlias,
        kind: ownField(item, 'kind'),
        bindsTo: ownField(item, 'bindsTo'),
      };
      break;
    }
  }
  if (!matchedMember || matchedMember.kind !== 'kar-sidecar') {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'Alias is not a KAR sidecar.',
      alias
    );
  }
  const graphBytes = bytesOf(ownMaterial(material, matchedMember.alias));
  if (!graphBytes)
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      'KAR sidecar bytes are missing.',
      matchedMember.alias
    );
  const imageBytes =
    matchedMember.bindsTo === 'host'
      ? copyNonDetachedBytes(rawHostBytes)
      : typeof matchedMember.bindsTo === 'string'
        ? bytesOf(ownMaterial(material, matchedMember.bindsTo))
        : undefined;
  if (!imageBytes)
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR image bytes are missing.',
      matchedMember.alias
    );
  try {
    const kar = createKarSession({
      image: imageBytes,
      graph: parseGraph(graphBytes, matchedMember.alias),
    });
    const evaluation = evaluateKar(kar, { proposition, plan });
    return { compositionRoot, alias: matchedMember.alias, evaluation };
  } catch (error) {
    if (error instanceof CompositionError) throw error;
    if (error instanceof KarError)
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        error.message,
        matchedMember.alias,
        error
      );
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      error instanceof Error ? error.message : String(error),
      matchedMember.alias,
      error
    );
  }
}

function queryMember(
  material: Record<string, MemberMaterial> | undefined,
  alias: string,
  kind: MemberKind,
  eql: string | undefined,
  question: string | undefined,
  input: ComposedQueryInput
): ComposedQueryMemberResult {
  const bytes = bytesOf(ownMaterial(material, alias));
  if (kind === 'v5-image' && eql && bytes)
    return queryImage(alias, bytes, eql, input);
  if (kind === 'v4-pack' && question && bytes)
    return queryPack(alias, bytes, question);
  if (input.requireQueryable) {
    throw new CompositionError(
      'COMPOSITION_NOT_QUERYABLE',
      `${alias} cannot answer this query.`,
      alias
    );
  }
  return { alias, kind, status: 'not-queryable' };
}

function queryImage(
  alias: string,
  bytes: Uint8Array,
  eql: string,
  input: ComposedQueryInput
): ComposedQueryMemberResult {
  try {
    const result = queryKnowledgeImageV5(bytes, eql);
    const row: ComposedQueryMemberResult = {
      alias,
      kind: 'v5-image',
      status: 'queried',
      planRoot: result.planRoot,
      resultRoot: result.resultRoot,
      hits: result.hits,
    };
    if (input.requirePolicy) {
      if (
        !input.policy ||
        typeof input.policy !== 'object' ||
        Array.isArray(input.policy) ||
        !input.principal
      ) {
        throw new CompositionError(
          'COMPOSITION_POLICY_INVALID',
          'requirePolicy needs a policy and a principal.',
          alias
        );
      }
      let authorization: ReturnType<typeof evaluateKnowledgeQueryPolicyV5>;
      try {
        authorization = evaluateKnowledgeQueryPolicyV5(
          bytes,
          result,
          input.policy,
          input.principal,
          'query'
        );
      } catch (error) {
        if (error instanceof CompositionError) throw error;
        const message = error instanceof Error ? error.message : String(error);
        throw new CompositionError(
          'COMPOSITION_POLICY_INVALID',
          message,
          alias,
          error
        );
      }
      if (authorization.decision !== 'allow') {
        throw new CompositionError(
          'COMPOSITION_POLICY_DENIED',
          `Policy decision for ${alias} is ${authorization.decision}.`,
          alias
        );
      }
      row.authorizationRoot = authorization.authorizationRoot;
    }
    return row;
  } catch (error) {
    if (error instanceof CompositionError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new CompositionError('COMPOSITION_INVALID', message, alias, error);
  }
}

function queryPack(
  alias: string,
  bytes: Uint8Array,
  question: string
): ComposedQueryMemberResult {
  try {
    const owned = new Uint8Array(bytes.byteLength);
    owned.set(bytes);
    const pack = mountPackFromBuffer(owned.buffer);
    const hits = query(pack, question);
    return { alias, kind: 'v4-pack', status: 'queried', hits };
  } catch (error) {
    if (error instanceof CompositionError) throw error;
    throw new CompositionError(
      'COMPOSITION_INVALID',
      error instanceof Error ? error.message : String(error),
      alias,
      error
    );
  }
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationRegistryUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const finalizationRegistryProbe: object = {};
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const objectToString = Object.prototype.toString;
const errorIsError = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const noop = (): void => {};

function hasErrorBrand(value: object): boolean {
  if (errorIsError?.(value)) return true;
  if (hasOwn(value, Symbol.toStringTag)) return true;
  try {
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    )
      return true;
    return objectToString.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasInternalSlot(
  fn: (() => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  if (typedArrayTagGetter) {
    try {
      if (typedArrayTagGetter.call(value) !== undefined) return false;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(dataViewByteLengthGetter, value)) return false;
  if (hasInternalSlot(arrayBufferByteLengthGetter, value)) return false;
  if (hasInternalSlot(sharedArrayBufferByteLength, value)) return false;
  if (hasInternalSlot(mapSizeGetter, value)) return false;
  if (hasInternalSlot(setSizeGetter, value)) return false;
  if (hasInternalSlot(dateValueOf, value)) return false;
  if (hasInternalSlot(regExpSourceGetter, value)) return false;
  if (hasInternalSlot(numberValueOf, value)) return false;
  if (hasInternalSlot(stringValueOf, value)) return false;
  if (hasInternalSlot(booleanValueOf, value)) return false;
  if (hasInternalSlot(symbolValueOf, value)) return false;
  if (hasInternalSlot(bigIntValueOf, value)) return false;
  try {
    weakMapHas.call(value, value);
    return false;
  } catch {
    /* not a WeakMap */
  }
  try {
    weakSetHas.call(value, value);
    return false;
  } catch {
    /* not a WeakSet */
  }
  try {
    promiseThen.call(value, noop, noop);
    return false;
  } catch {
    /* not a Promise */
  }
  if (weakRefDeref) {
    try {
      weakRefDeref.call(value);
      return false;
    } catch {
      /* not a WeakRef */
    }
  }
  if (finalizationRegistryUnregister) {
    try {
      finalizationRegistryUnregister.call(value, finalizationRegistryProbe);
      return false;
    } catch {
      /* not a FinalizationRegistry */
    }
  }
  if (hasErrorBrand(value)) return false;
  const tag = objectToString.call(value);
  if (tag === '[object Arguments]') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (typedArrayTagGetter) {
    try {
      return typedArrayTagGetter.call(value) === 'Uint8Array';
    } catch {
      return false;
    }
  }
  return value instanceof Uint8Array;
}

function copyNonDetachedBytes(value: unknown): Uint8Array | undefined {
  if (!isUint8Array(value)) return undefined;
  try {
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : value.buffer;
    const byteOffset = typedArrayByteOffsetGetter
      ? (typedArrayByteOffsetGetter.call(value) as number)
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? (typedArrayByteLengthGetter.call(value) as number)
      : value.byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength).slice();
  } catch {
    return undefined;
  }
}

function snapshotVerifyOptions(material: unknown): CompositionVerifyOptions {
  if (!isPlainObject(material)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition material options must be an object.',
      'material'
    );
  }
  const out: CompositionVerifyOptions = {};
  const rawHostBytes = ownField(material, 'hostBytes');
  if (rawHostBytes !== undefined) {
    const copied = copyNonDetachedBytes(rawHostBytes);
    if (!copied) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composition hostBytes must be a non-detached Uint8Array.',
        'host'
      );
    }
    out.hostBytes = copied;
  }
  const rawMembers = ownField(material, 'members');
  if (rawMembers !== undefined) {
    out.members = snapshotMembersMap(rawMembers, 'members');
  }
  const rawNested = ownField(material, 'nested');
  if (rawNested !== undefined) {
    if (!isPlainObject(rawNested)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composition nested material must be an object.',
        'nested'
      );
    }
    const nestedOut = Object.create(null) as NonNullable<
      CompositionVerifyOptions['nested']
    >;
    for (const alias of Object.keys(rawNested)) {
      nestedOut[alias] = snapshotMemberEntry(
        rawNested[alias],
        alias
      ) as NonNullable<CompositionVerifyOptions['nested']>[string];
    }
    out.nested = nestedOut;
  }
  const requireMaterial = ownField(material, 'requireMaterial');
  if (requireMaterial !== undefined)
    out.requireMaterial = requireMaterial as boolean;
  const domainPackRoot = ownField(material, 'domainPackRoot');
  if (domainPackRoot !== undefined)
    out.domainPackRoot =
      domainPackRoot as CompositionVerifyOptions['domainPackRoot'];
  const karBinder = ownField(material, 'karBinder');
  if (karBinder !== undefined)
    out.karBinder = karBinder as CompositionVerifyOptions['karBinder'];
  return out;
}

const MAX_MATERIAL_SNAPSHOT_DEPTH = 32;
const activeSnapshotMembers = new Set<object>();

function snapshotMembersMap(
  rawMembers: unknown,
  path: string
): Record<string, MemberMaterial> {
  if (!isPlainObject(rawMembers)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition members material must be an object.',
      path
    );
  }
  if (activeSnapshotMembers.has(rawMembers)) {
    throw new CompositionError('COMPOSITION_CYCLE', 'Composition members material contains a cycle.', path);
  }
  if (activeSnapshotMembers.size >= MAX_MATERIAL_SNAPSHOT_DEPTH) {
    throw new CompositionError(
      'COMPOSITION_DEPTH_EXCEEDED',
      `Composition members material exceeds maximum depth (${MAX_MATERIAL_SNAPSHOT_DEPTH}).`,
      path
    );
  }
  activeSnapshotMembers.add(rawMembers);
  try {
    const out = Object.create(null) as Record<string, MemberMaterial>;
    for (const alias of Object.keys(rawMembers)) {
      out[alias] = snapshotMemberEntry(rawMembers[alias], alias);
    }
    return out;
  } finally {
    activeSnapshotMembers.delete(rawMembers);
  }
}

function snapshotMemberEntry(entry: unknown, path: string): MemberMaterial {
  if (!isPlainObject(entry)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition member material must be an object.',
      path
    );
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(entry)) {
    const val = entry[key];
    if (key === 'bytes' || key === 'hostBytes' || key === 'parentBytes') {
      if (val !== undefined) {
        const copied = copyNonDetachedBytes(val);
        if (!copied) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            `Composition ${key} must be a non-detached Uint8Array.`,
            path
          );
        }
        out[key] = copied;
      }
    } else if (key === 'members' && val !== undefined) {
      out[key] = snapshotMembersMap(val, path);
    } else if (key === 'files' && Array.isArray(val)) {
      const filesLen = val.length;
      const filesCopy: { path: string; bytes: Uint8Array }[] = [];
      for (let i = 0; i < filesLen; i += 1) {
        if (!hasOwn(val, i)) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            'Composition file entry is malformed.',
            path
          );
        }
        const fileEntry = val[i];
        if (!isPlainObject(fileEntry)) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            'Composition file entry is malformed.',
            path
          );
        }
        const fPath = ownField(fileEntry, 'path');
        const fBytes = copyNonDetachedBytes(ownField(fileEntry, 'bytes'));
        if (typeof fPath !== 'string' || !fBytes) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            'Composition file entry is malformed.',
            path
          );
        }
        filesCopy.push({ path: fPath, bytes: fBytes });
      }
      if (val.length !== filesLen) {
        throw new CompositionError(
          'COMPOSITION_INVALID',
          'Composition file entry is malformed.',
          path
        );
      }
      out[key] = filesCopy;
    } else {
      Object.defineProperty(out, key, {
        value: val,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return out as unknown as MemberMaterial;
}

function ownMaterial(
  material: Record<string, MemberMaterial> | undefined,
  alias: string
): MemberMaterial | undefined {
  if (
    !material ||
    typeof material !== 'object' ||
    Array.isArray(material) ||
    !hasOwn(material, alias)
  ) {
    return undefined;
  }
  return material[alias];
}

function bytesOf(material: MemberMaterial | undefined): Uint8Array | undefined {
  if (!isPlainObject(material)) return undefined;
  return copyNonDetachedBytes(ownField(material, 'bytes'));
}

function parseGraph(bytes: Uint8Array, path: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR sidecar is not valid UTF-8 JSON.',
      path,
      error
    );
  }
}
