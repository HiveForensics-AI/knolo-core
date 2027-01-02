import { types as UTIL_TYPES } from 'node:util';
import { canonicalize, verify as verifyKar } from '../dist/index.js';
import { mountKnowledgeImageV5 } from '../../../packages/core/dist/index.js';
import { projectKnowledgeImage } from './adapter.mjs';

const textDecoder = new TextDecoder();
const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SP_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;

function hasExoticBrand(value) {
  try {
    if (
      UTIL_TYPES.isNativeError(value) ||
      UTIL_TYPES.isDate(value) ||
      UTIL_TYPES.isRegExp(value) ||
      UTIL_TYPES.isMap(value) ||
      UTIL_TYPES.isSet(value) ||
      UTIL_TYPES.isWeakMap(value) ||
      UTIL_TYPES.isWeakSet(value) ||
      UTIL_TYPES.isPromise(value) ||
      UTIL_TYPES.isAnyArrayBuffer(value) ||
      UTIL_TYPES.isArrayBufferView(value) ||
      UTIL_TYPES.isBoxedPrimitive(value) ||
      UTIL_TYPES.isArgumentsObject(value) ||
      UTIL_TYPES.isGeneratorObject(value) ||
      UTIL_TYPES.isAsyncFunction(value) ||
      UTIL_TYPES.isMapIterator(value) ||
      UTIL_TYPES.isSetIterator(value) ||
      UTIL_TYPES.isModuleNamespaceObject(value) ||
      UTIL_TYPES.isExternal(value)
    ) {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF !== undefined) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINAL_REG_UNREG !== undefined) {
    try {
      REFLECT_APPLY(FINAL_REG_UNREG, value, [value]);
      return true;
    } catch {}
  }
  if (URL_HREF_GET !== undefined) {
    try {
      REFLECT_APPLY(URL_HREF_GET, value, []);
      return true;
    } catch {}
  }
  if (URL_SP_HAS !== undefined) {
    try {
      REFLECT_APPLY(URL_SP_HAS, value, ['']);
      return true;
    } catch {}
  }
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function readOwn(record, key) {
  if (!isPlainRecord(record)) return { ok: false, value: undefined };
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, value: undefined };
    }
    return { ok: true, value: record[key] };
  } catch {
    return { ok: false, value: undefined };
  }
}

function formatError(error) {
  try {
    if (
      typeof error === 'object' &&
      error !== null &&
      UTIL_TYPES.isNativeError(error)
    ) {
      return typeof error.message === 'string' ? error.message : 'Error';
    }
    if (typeof error === 'string') return error;
    if (
      typeof error === 'number' ||
      typeof error === 'boolean' ||
      typeof error === 'bigint'
    ) {
      return String(error);
    }
    return 'unknown error';
  } catch {
    return 'unknown error';
  }
}

function snapshotEvidence(rawEvidence, maxLen) {
  if (rawEvidence === undefined) {
    return { ok: true, rows: [], ids: [] };
  }
  let len;
  try {
    if (!ARRAY_IS_ARRAY(rawEvidence)) {
      return { ok: false, rows: [], ids: [] };
    }
    len = rawEvidence.length;
  } catch {
    return { ok: false, rows: [], ids: [] };
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxLen
  ) {
    return { ok: false, rows: [], ids: [] };
  }
  const rows = [];
  const ids = [];
  for (let index = 0; index < len; index += 1) {
    let row;
    try {
      if (!REFLECT_APPLY(HAS_OWN, rawEvidence, [index])) {
        return { ok: false, rows: [], ids: [] };
      }
      row = rawEvidence[index];
    } catch {
      return { ok: false, rows: [], ids: [] };
    }
    const idRead = readOwn(row, 'id');
    const textRead = readOwn(row, 'text');
    if (
      !idRead.ok ||
      !textRead.ok ||
      typeof idRead.value !== 'string' ||
      (textRead.value !== undefined && typeof textRead.value !== 'string')
    ) {
      return { ok: false, rows: [], ids: [] };
    }
    rows.push({ id: idRead.value, text: textRead.value });
    ids.push(idRead.value);
  }
  let endLen;
  try {
    endLen = rawEvidence.length;
  } catch {
    return { ok: false, rows: [], ids: [] };
  }
  if (!Object.is(endLen, len)) {
    return { ok: false, rows: [], ids: [] };
  }
  return { ok: true, rows, ids };
}

/**
 * Recompute KAR from the mounted image, the sidecar, the query, and the plan.
 * Rejects any claimed envelope that disagrees, including a wrong state root.
 */
export function verifyKnoloKar(envelope) {
  if (!isPlainRecord(envelope)) {
    return { ok: false, reason: 'IMAGE_REJECTED invalid input envelope' };
  }
  const imageBytesRead = readOwn(envelope, 'imageBytes');
  const sidecarRead = readOwn(envelope, 'sidecar');
  const queryRead = readOwn(envelope, 'query');
  const planRead = readOwn(envelope, 'plan');
  const claimedRead = readOwn(envelope, 'claimed');
  if (
    !imageBytesRead.ok ||
    !sidecarRead.ok ||
    !queryRead.ok ||
    !planRead.ok ||
    !claimedRead.ok
  ) {
    return { ok: false, reason: 'IMAGE_REJECTED invalid input envelope' };
  }
  const imageBytes = imageBytesRead.value;
  const sidecar = sidecarRead.value;
  const query = queryRead.value;
  const plan = planRead.value;
  const claimed = claimedRead.value;

  let image;
  try {
    image = mountKnowledgeImageV5(imageBytes);
  } catch (error) {
    return { ok: false, reason: `IMAGE_REJECTED ${formatError(error)}` };
  }

  const sidecarStateRoot = readOwn(sidecar, 'stateRoot');
  if (!sidecarStateRoot.ok || sidecarStateRoot.value !== image.stateRoot) {
    return { ok: false, reason: 'GRAPH_NOT_BOUND' };
  }
  const projection = projectKnowledgeImage(image);
  const sidecarKnowledgeRoot = readOwn(sidecar, 'knowledgeRoot');
  const sidecarGraphRead = readOwn(sidecar, 'graph');
  const graphKnowledgeRoot = readOwn(sidecarGraphRead.value, 'knowledgeRoot');
  if (
    !sidecarKnowledgeRoot.ok ||
    !sidecarGraphRead.ok ||
    !graphKnowledgeRoot.ok ||
    sidecarKnowledgeRoot.value !== projection.knowledgeRoot ||
    graphKnowledgeRoot.value !== projection.knowledgeRoot
  ) {
    return { ok: false, reason: 'GRAPH_NOT_BOUND' };
  }

  const claimedKarRead = readOwn(claimed, 'kar');
  const claimedImageRead = readOwn(claimed, 'image');
  const claimedImageStateRoot = readOwn(claimedImageRead.value, 'stateRoot');
  if (
    !claimedKarRead.ok ||
    !isPlainRecord(claimedKarRead.value) ||
    !claimedImageRead.ok ||
    !claimedImageStateRoot.ok ||
    claimedImageStateRoot.value !== image.stateRoot
  ) {
    return { ok: false, reason: 'STATE_ROOT_MISMATCH' };
  }
  const claimedKar = claimedKarRead.value;

  let verdict;
  try {
    verdict = verifyKar(
      projection.image,
      sidecarGraphRead.value,
      query,
      plan,
      claimedKar
    );
  } catch (error) {
    return { ok: false, reason: `RESULT_MISMATCH ${formatError(error)}` };
  }
  const verdictOk = readOwn(verdict, 'ok');
  const verdictReason = readOwn(verdict, 'reason');
  if (!verdictOk.ok || verdictOk.value !== true) {
    return {
      ok: false,
      reason: `RESULT_MISMATCH ${typeof verdictReason.value === 'string' ? verdictReason.value : 'INVALID_VERDICT'}`,
    };
  }

  const claimedEvidenceRead = readOwn(claimed, 'evidence');
  if (!claimedEvidenceRead.ok) {
    return { ok: false, reason: 'EVIDENCE_MISMATCH' };
  }
  const maxEvidence = Math.max(image.objects.length * 4, 100_000);
  const snapped = snapshotEvidence(claimedEvidenceRead.value, maxEvidence);
  if (!snapped.ok) {
    return { ok: false, reason: 'EVIDENCE_MISMATCH' };
  }

  const karEvidenceIdsRead = readOwn(claimedKar, 'evidenceIds');
  if (!karEvidenceIdsRead.ok) {
    return { ok: false, reason: 'EVIDENCE_MISMATCH' };
  }
  let evidenceMatches = false;
  try {
    evidenceMatches =
      canonicalize(snapped.ids) === canonicalize(karEvidenceIdsRead.value);
  } catch {
    evidenceMatches = false;
  }
  if (!evidenceMatches) {
    return { ok: false, reason: 'EVIDENCE_MISMATCH' };
  }

  const objects = new Map(image.objects.map((object) => [object.id, object]));
  for (const row of snapped.rows) {
    const object = objects.get(row.id);
    if (!object) return { ok: false, reason: 'EVIDENCE_MISMATCH' };
    if (
      row.text !== undefined &&
      row.text !== textDecoder.decode(object.bytes)
    ) {
      return { ok: false, reason: 'EVIDENCE_BYTES_MISMATCH' };
    }
  }

  const claimedFrontiersRead = readOwn(claimed, 'frontiers');
  if (!claimedFrontiersRead.ok) {
    return { ok: false, reason: 'FRONTIER_MISMATCH' };
  }
  if (claimedFrontiersRead.value !== undefined) {
    if (!isPlainRecord(claimedFrontiersRead.value)) {
      return { ok: false, reason: 'FRONTIER_MISMATCH' };
    }
    const karFrontiersRead = readOwn(claimedKar, 'frontiers');
    if (!karFrontiersRead.ok) {
      return { ok: false, reason: 'FRONTIER_MISMATCH' };
    }
    let matches = false;
    try {
      matches =
        canonicalize(claimedFrontiersRead.value) ===
        canonicalize(karFrontiersRead.value);
    } catch {
      matches = false;
    }
    if (!matches) {
      return { ok: false, reason: 'FRONTIER_MISMATCH' };
    }
  }
  return { ok: true, reason: 'MATCH' };
}
