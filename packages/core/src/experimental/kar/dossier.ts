import { digest } from './canonicalize.js';
import { explainKarResult } from './explain.js';
import { createKarSession, evaluateKar, type KarSession } from './session.js';
import { KarError } from './types.js';
import {
  type Decision,
  type Frontier,
  type KarEvaluation,
  type KarResult,
  type KarSelectedEvidence,
  type Roots,
  type Status,
  type Witness,
} from './types.js';
import type { KarVerification } from './verify.js';
import { verifyKar } from './verify.js';
import { canonicalize } from './canonicalize.js';
import type { KarImageInput } from './v5.js';

/**
 * Packaging over a frozen kar-1-research-1 evaluation.
 * A dossier does not create a semantic root and does not change retrieval.
 */

export const KAR_DOSSIER_FORMAT = 'kar-evidence-dossier-1' as const;

export type KarDossierManifest = {
  format: typeof KAR_DOSSIER_FORMAT;
  queryDigest: string;
  image: {
    stateRoot: string | null;
    knowledgeRoot: string;
    objectRoot: string | null;
    commitDigest: string | null;
  };
  semanticRoot: string;
  planRoot: string;
  karRoot: string;
  resultDigest: string;
};

export type KarDossierFrontier = {
  frontier: Frontier;
  evidenceIds: string[];
  evidence: KarSelectedEvidence[];
};

export type KarDossier = {
  format: typeof KAR_DOSSIER_FORMAT;
  experimental: true;
  proposition: string;
  status: Status;
  statusStatement: string;
  support: KarDossierFrontier;
  opposition: KarDossierFrontier;
  qualification: KarDossierFrontier;
  temporal: KarDossierFrontier;
  authority: KarDossierFrontier;
  selectedEvidence: KarSelectedEvidence[];
  anchor: {
    mode: string | null;
    procedure: string | null;
    witness: { nodeId: string; queryTerm?: string }[] | null;
    anchorRoot: string | null;
  };
  witnesses: Witness[];
  coverage: Decision['coverage'] | null;
  roots: Roots & { stateRoot: string | null };
  whySelected: string[];
  certificate: KarResult;
  manifest: KarDossierManifest;
  evaluation: KarEvaluation;
};

export function karDossierStatusStatement(status: Status): string {
  if (status === 'SATISFIED') return 'Evidence requirements satisfied';
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') return 'Evidence requirements not satisfied';
  return `Evaluation did not decide evidence requirements: ${status}`;
}

/**
 * Build one dossier for one proposition.
 * Uses the frozen session, evaluation, explanation, and certificate only.
 */
export function createKarDossier(input: {
  image: KarImageInput;
  graph: unknown;
  plan: unknown;
  proposition: string;
}): KarDossier {
  const session = createKarSession({ image: input.image, graph: input.graph });
  const evaluation = evaluateKar(session, { proposition: input.proposition, plan: input.plan });
  return dossierFromEvaluation(session, evaluation);
}

export function renderKarDossier(dossier: KarDossier): string {
  const lines: string[] = [];
  lines.push('PROPOSITION');
  lines.push(dossier.proposition);
  lines.push('');
  lines.push('STATUS');
  lines.push(dossier.status);
  lines.push(dossier.statusStatement);
  lines.push('');
  lines.push('SELECTED EVIDENCE');
  pushEvidence(lines, dossier.selectedEvidence);
  lines.push('');
  lines.push('SUPPORT');
  pushEvidence(lines, dossier.support.evidence);
  lines.push('');
  lines.push('OPPOSITION');
  pushEvidence(lines, dossier.opposition.evidence);
  lines.push('');
  lines.push('QUALIFICATIONS');
  pushEvidence(lines, dossier.qualification.evidence);
  lines.push('');
  lines.push('TEMPORAL/APPLICABILITY');
  pushEvidence(lines, dossier.temporal.evidence);
  lines.push('');
  lines.push('AUTHORITY');
  pushEvidence(lines, dossier.authority.evidence);
  lines.push('');
  lines.push('WHY THESE ITEMS WERE SELECTED');
  if (dossier.whySelected.length === 0) lines.push('(none)');
  for (const reason of dossier.whySelected) lines.push(reason);
  lines.push('');
  lines.push('CERTIFICATE ROOTS');
  lines.push(`KnowledgeRoot ${dossier.roots.knowledgeRoot}`);
  lines.push(`SemanticRoot ${dossier.roots.semanticRoot}`);
  lines.push(`PlanRoot ${dossier.roots.planRoot}`);
  lines.push(`AnchorRoot ${dossier.roots.anchorRoot}`);
  lines.push(`FrontierRoot ${dossier.roots.frontierRoot}`);
  lines.push(`EvidenceSetRoot ${dossier.roots.evidenceSetRoot}`);
  lines.push(`DecisionRoot ${dossier.roots.decisionRoot}`);
  lines.push(`KARRoot ${dossier.roots.karRoot}`);
  lines.push(`QueryRoot ${dossier.roots.queryRoot}`);
  lines.push(`FrontierWitnessRoot ${dossier.roots.frontierWitnessRoot}`);
  if (dossier.roots.stateRoot) lines.push(`V5StateRoot ${dossier.roots.stateRoot}`);
  lines.push('');
  lines.push('HOW TO VERIFY');
  lines.push('Recompute the frozen KAR certificate from the Knowledge Image, the Committed Evidence Graph, the plan, and the proposition.');
  lines.push('knolo kar dossier verify <dossier-directory>');
  lines.push('A change to the certificate, manifest, selected evidence, or this rendering fails closed.');
  lines.push('');
  return lines.join('\n');
}

type DossierVerificationInput = {
  image: KarImageInput;
  graph: unknown;
  plan: unknown;
  proposition: string;
  manifest: unknown;
  certificate: unknown;
  evaluation?: unknown;
  evidenceMarkdown?: string;
};

type SnapshotField = { present: boolean; value: unknown };

class DossierInputError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DossierInputError';
    this.code = code;
  }
}

const DOSSIER_INPUT_KEYS: ReadonlySet<string> = new Set([
  'image',
  'graph',
  'plan',
  'proposition',
  'manifest',
  'certificate',
  'evaluation',
  'evidenceMarkdown',
]);
const DOSSIER_MANIFEST_KEYS: ReadonlySet<string> = new Set([
  'format',
  'queryDigest',
  'image',
  'semanticRoot',
  'planRoot',
  'karRoot',
  'resultDigest',
]);
const DOSSIER_MANIFEST_IMAGE_KEYS: ReadonlySet<string> = new Set([
  'stateRoot',
  'knowledgeRoot',
  'objectRoot',
  'commitDigest',
]);

function rejectDossierInput(message: string): never {
  throw new DossierInputError('KAR_RESULT_INVALID', message);
}

function isPlainDossierRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function defineDossierValue(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * Read one own property through its descriptor, so an accessor runs at most
 * once per snapshot and the observed value is the one every later step uses.
 */
function readOwnDossierField(
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(target, key),
): SnapshotField {
  if (!descriptor) return { present: false, value: undefined };
  if ('get' in descriptor || 'set' in descriptor) {
    return { present: true, value: descriptor.get ? descriptor.get.call(target) : undefined };
  }
  return { present: true, value: descriptor.value };
}

type StrictSnapshotState = { seen: Set<object> };

/**
 * Copy untrusted dossier JSON once into fresh plain data.
 *
 * Rejects undefined, -0, non-finite numbers, bigint, functions, symbols,
 * cycles, non-plain objects, symbol keys, non-enumerable own keys, sparse
 * arrays, arrays with extra own properties, and unknown keys on the closed
 * manifest objects. Inherited properties are never read.
 */
function snapshotDossierJson(
  value: unknown,
  path: string,
  state: StrictSnapshotState,
  allowedKeys: ReadonlySet<string> | null,
): unknown {
  if (value === null) return null;
  if (value === undefined) rejectDossierInput(path + ' is undefined; use null or omit the field.');
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return value;
  if (type === 'number') {
    const number = value as number;
    if (!Number.isFinite(number)) rejectDossierInput(path + ' is not a finite number.');
    if (Object.is(number, -0)) rejectDossierInput(path + ' is -0, which is not a JSON value.');
    return number;
  }
  if (type !== 'object') rejectDossierInput(path + ' is not a JSON value (' + type + ').');
  const object = value as object;
  if (state.seen.has(object)) rejectDossierInput(path + ' is circular.');
  state.seen.add(object);
  try {
    if (Array.isArray(object)) return snapshotDossierArray(object, path, state);
    return snapshotDossierRecord(object, path, state, allowedKeys);
  } finally {
    state.seen.delete(object);
  }
}

function snapshotDossierArray(array: unknown[], path: string, state: StrictSnapshotState): unknown[] {
  const length = readOwnDossierField(array, 'length').value;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
    rejectDossierInput(path + ' has an invalid array length.');
  }
  const arrayDescriptors = new Map<string, PropertyDescriptor>();
  for (const key of Reflect.ownKeys(array)) {
    if (typeof key === 'symbol') rejectDossierInput(path + ' has a symbol key.');
    if (key === 'length') continue;
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) {
      rejectDossierInput(path + ' has an extra array property ' + key + '.');
    }
    const descriptor = Object.getOwnPropertyDescriptor(array, key);
    if (!descriptor || !descriptor.enumerable) rejectDossierInput(path + '[' + key + '] is not enumerable.');
    arrayDescriptors.set(key, descriptor);
  }
  // Elements are appended one by one; the array is never pre-sized from length.
  const out: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const key = String(index);
    const read = arrayDescriptors.has(key)
      ? readOwnDossierField(array, key, arrayDescriptors.get(key))
      : readOwnDossierField(array, key);
    if (!read.present) rejectDossierInput(path + '[' + index + '] is a sparse array hole.');
    out.push(snapshotDossierJson(read.value, path + '[' + index + ']', state, null));
  }
  return out;
}

function snapshotDossierRecord(
  record: object,
  path: string,
  state: StrictSnapshotState,
  allowedKeys: ReadonlySet<string> | null,
): Record<string, unknown> {
  if (!isPlainDossierRecord(record)) rejectDossierInput(path + ' must be a plain object.');
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(record)) {
    if (typeof key === 'symbol') rejectDossierInput(path + ' has a symbol key.');
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor) continue;
    if (!descriptor.enumerable) rejectDossierInput(path + '.' + key + ' is not enumerable.');
    if (allowedKeys && !allowedKeys.has(key)) rejectDossierInput(path + '.' + key + ' is not a known key.');
    const read = readOwnDossierField(record, key, descriptor);
    let nestedAllowed: ReadonlySet<string> | null = null;
    if (path === 'manifest' && key === 'image') nestedAllowed = DOSSIER_MANIFEST_IMAGE_KEYS;
    defineDossierValue(out, key, snapshotDossierJson(read.value, path + '.' + key, state, nestedAllowed));
  }
  return out;
}

type LenientSnapshotState = { copies: WeakMap<object, unknown> };

/**
 * Copy graph and plan once, reading every own property at most once, without
 * changing which graph or plan values the KAR validators accept.
 */
function snapshotDossierGraphValue(value: unknown, state: LenientSnapshotState): unknown {
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) return value;
  const object = value as object;
  if (state.copies.has(object)) return state.copies.get(object);
  if (Array.isArray(object)) {
    const length = readOwnDossierField(object, 'length').value;
    const out: unknown[] = [];
    state.copies.set(object, out);
    const size = typeof length === 'number' && Number.isSafeInteger(length) && length > 0 ? length : 0;
    for (let index = 0; index < size; index += 1) {
      const read = readOwnDossierField(object, String(index));
      if (read.present) out[index] = snapshotDossierGraphValue(read.value, state);
    }
    out.length = size;
    for (const key of Reflect.ownKeys(object)) {
      if (key === 'length') continue;
      if (typeof key === 'string') {
        const index = Number(key);
        if (Number.isInteger(index) && index >= 0 && index < size && String(index) === key) continue;
      }
      copyLenientProperty(object, out, key, state);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(object);
  if (proto !== Object.prototype && proto !== null) return value;
  const out: Record<string, unknown> = proto === null ? Object.create(null) as Record<string, unknown> : {};
  state.copies.set(object, out);
  for (const key of Reflect.ownKeys(object)) copyLenientProperty(object, out, key, state);
  return out;
}

function copyLenientProperty(source: object, target: object, key: PropertyKey, state: LenientSnapshotState): void {
  const descriptor = Object.getOwnPropertyDescriptor(source, key);
  if (!descriptor) return;
  const value = 'get' in descriptor || 'set' in descriptor
    ? (descriptor.get ? descriptor.get.call(source) : undefined)
    : descriptor.value;
  Object.defineProperty(target, key, {
    value: snapshotDossierGraphValue(value, state),
    enumerable: descriptor.enumerable === true,
    writable: true,
    configurable: true,
  });
}

/** Pin the image to the bytes a mounted image would be remounted from. */
function snapshotDossierImage(image: unknown): unknown {
  if (image instanceof Uint8Array) return new Uint8Array(image);
  if (image instanceof ArrayBuffer) return image.slice(0);
  if (image && typeof image === 'object') {
    const bytes = readOwnDossierField(image, 'bytes');
    if (bytes.present && bytes.value instanceof Uint8Array) {
      const stateRoot = readOwnDossierField(image, 'stateRoot').value;
      const commitDigest = readOwnDossierField(image, 'commitDigest').value;
      const commit = readOwnDossierField(image, 'commit').value;
      const objects = readOwnDossierField(image, 'objects').value;
      if (
        typeof stateRoot === 'string'
        && typeof commitDigest === 'string'
        && commit !== undefined
        && Array.isArray(objects)
      ) {
        return new Uint8Array(bytes.value as Uint8Array);
      }
    }
  }
  return image;
}

function snapshotDossierInput(input: unknown): DossierVerificationInput {
  if (!isPlainDossierRecord(input)) rejectDossierInput('Dossier verification input must be a plain object.');
  const fields: Record<string, SnapshotField> = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key === 'symbol') rejectDossierInput('Dossier verification input has a symbol key.');
    if (!DOSSIER_INPUT_KEYS.has(key)) rejectDossierInput('Dossier verification input has an unknown key ' + key + '.');
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || !descriptor.enumerable) {
      rejectDossierInput('Dossier verification input.' + key + ' is not enumerable.');
    }
    fields[key] = readOwnDossierField(input, key, descriptor);
  }
  const field = (key: string): SnapshotField => fields[key] ?? { present: false, value: undefined };
  const lenient: LenientSnapshotState = { copies: new WeakMap() };
  const strict: StrictSnapshotState = { seen: new Set() };
  const snapshot = {
    image: snapshotDossierImage(field('image').value),
    graph: snapshotDossierGraphValue(field('graph').value, lenient),
    plan: snapshotDossierGraphValue(field('plan').value, lenient),
    proposition: field('proposition').value,
    manifest: snapshotDossierJson(field('manifest').value, 'manifest', strict, DOSSIER_MANIFEST_KEYS),
    certificate: snapshotDossierJson(field('certificate').value, 'certificate', strict, null),
  } as DossierVerificationInput;
  const evaluation = field('evaluation');
  // An absent or undefined evaluation was never compared; null is compared.
  if (evaluation.present && evaluation.value !== undefined) {
    snapshot.evaluation = snapshotDossierJson(evaluation.value, 'evaluation', strict, null);
  }
  const evidenceMarkdown = field('evidenceMarkdown');
  if (evidenceMarkdown.present) snapshot.evidenceMarkdown = evidenceMarkdown.value as string;
  return snapshot;
}

function dossierFailure(error: unknown): KarVerification {
  try {
    if (error instanceof DossierInputError) return { ok: false, code: error.code, reason: error.message };
    if (error instanceof KarError) return { ok: false, code: error.code, reason: error.message };
    const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'KAR_RESULT_INVALID';
    const reason = error instanceof Error ? error.message : 'Dossier verification failed.';
    return { ok: false, code, reason };
  } catch {
    return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'Dossier verification failed.' };
  }
}

/**
 * Recompute the dossier and compare committed fields.
 * Filesystem access stays in the caller.
 * The input, manifest, certificate, and evaluation are snapshotted once, and
 * every malformed input fails closed with { ok: false }.
 */
export function verifyKarDossier(input: DossierVerificationInput): KarVerification {
  try {
    return verifyDossierSnapshot(snapshotDossierInput(input));
  } catch (error) {
    return dossierFailure(error);
  }
}

function verifyDossierSnapshot(input: DossierVerificationInput): KarVerification {
  let verdict: KarVerification;
  try {
    verdict = verifyKar({
      image: input.image,
      graph: input.graph,
      proposition: input.proposition,
      plan: input.plan,
      result: input.certificate,
    });
  } catch (error) {
    return dossierFailure(error);
  }
  if (!verdict.ok) return verdict;
  let actual: KarDossier;
  try {
    actual = createKarDossier(input);
  } catch (error) {
    let code = 'KAR_RESULT_MISMATCH';
    let reason = 'Dossier recomputation failed.';
    try {
      if (error instanceof Error && 'code' in error && typeof error.code === 'string') code = error.code;
      if (error instanceof Error) reason = error.message;
    } catch {
      // keep defaults
    }
    return { ok: false, code, reason };
  }
  if (canonicalize(input.manifest) !== canonicalize(actual.manifest)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier manifest mismatch', status: actual.status };
  }
  if (canonicalize(input.certificate) !== canonicalize(actual.certificate)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier certificate mismatch', status: actual.status };
  }
  if (input.evaluation !== undefined && canonicalize(input.evaluation) !== canonicalize(actual.evaluation)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier result mismatch', status: actual.status };
  }
  if (input.evidenceMarkdown !== undefined && input.evidenceMarkdown !== renderKarDossier(actual)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier rendering mismatch', status: actual.status };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function dossierFromEvaluation(session: KarSession, evaluation: KarEvaluation): KarDossier {
  const explanation = explainKarResult(session, evaluation);
  const byId = new Map(evaluation.selectedEvidence.map((row) => [row.id, row]));
  const whySelected = explanation.evidence
    .filter((row) => row.selected)
    .map((row) => `${row.evidenceId} ${row.frontier} ${row.reason}`);
  const manifest: KarDossierManifest = {
    format: KAR_DOSSIER_FORMAT,
    queryDigest: digest(evaluation.proposition),
    image: {
      stateRoot: evaluation.image.stateRoot,
      knowledgeRoot: evaluation.image.knowledgeRoot,
      objectRoot: evaluation.image.objectRoot,
      commitDigest: evaluation.image.commitDigest,
    },
    semanticRoot: evaluation.certificate.roots.semanticRoot,
    planRoot: evaluation.certificate.roots.planRoot,
    karRoot: evaluation.certificate.roots.karRoot,
    resultDigest: digest(evaluation.certificate),
  };
  return {
    format: KAR_DOSSIER_FORMAT,
    experimental: true,
    proposition: evaluation.proposition,
    status: evaluation.status,
    statusStatement: karDossierStatusStatement(evaluation.status),
    support: frontierSection('F_S', evaluation, byId, session),
    opposition: frontierSection('F_O', evaluation, byId, session),
    qualification: frontierSection('F_Q', evaluation, byId, session),
    temporal: frontierSection('F_T', evaluation, byId, session),
    authority: frontierSection('F_A', evaluation, byId, session),
    selectedEvidence: evaluation.selectedEvidence,
    anchor: explanation.anchor,
    witnesses: evaluation.witnesses,
    coverage: evaluation.certificate.decision.coverage,
    roots: { ...evaluation.certificate.roots, stateRoot: evaluation.image.stateRoot },
    whySelected,
    certificate: evaluation.certificate,
    manifest,
    evaluation,
  };
}

function frontierSection(
  frontier: Frontier,
  evaluation: KarEvaluation,
  byId: Map<string, KarSelectedEvidence>,
  session: KarSession,
): KarDossierFrontier {
  const evidenceIds = evaluation.frontiers[frontier];
  const evidence = evidenceIds.map((id) => byId.get(id) ?? evidenceRow(session, id, [frontier]));
  return { frontier, evidenceIds, evidence };
}

function evidenceRow(session: KarSession, id: string, frontiers: Frontier[]): KarSelectedEvidence {
  const object = session.objects.get(id);
  const row: KarSelectedEvidence = { id, frontiers };
  const text = object?.text ?? session.texts.get(id);
  if (text !== undefined) row.text = text;
  if (object?.source !== undefined) row.source = object.source;
  if (object?.metadata !== undefined) row.metadata = object.metadata;
  return row;
}

function pushEvidence(lines: string[], rows: readonly KarSelectedEvidence[]): void {
  if (rows.length === 0) {
    lines.push('(none)');
    return;
  }
  for (const row of rows) {
    const source = row.source ? `  source ${row.source}` : '';
    const frontiers = row.frontiers.length > 0 ? `  frontiers ${row.frontiers.join(',')}` : '';
    lines.push(`${row.id}${source}${frontiers}`);
    if (row.text !== undefined) lines.push(row.text);
  }
}
