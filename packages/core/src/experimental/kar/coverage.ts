import { resolveAnchor } from './anchor.js';
import { canonicalize, digest } from './canonicalize.js';
import { closeFrontiers, type Admission } from './closure.js';
import { floorMicros } from './cover.js';
import { karDossierStatusStatement } from './dossier.js';
import { createKarSession, evaluateKar, type KarSession } from './session.js';
import {
  FRONTIERS,
  KarError,
  type Decision,
  type Frontier,
  type KarResult,
  type Plan,
  type Status,
} from './types.js';
import type { KarVerification } from './verify.js';
import type { KarImageInput } from './v5.js';

/**
 * Packaging over frozen kar-1-research-1 evaluations.
 * CoverageRoot is not an input to KARRoot and is not written into a KarResult.
 * The second closure pass is read-only: its admissions are not passed to selectCover.
 */

export const KAR_COVERAGE_FORMAT = 'kar-coverage-report-1' as const;
export const KAR_COVERAGE_MAX_CASES = 32 as const;

export type KarCoverageDisposition = 'met' | 'gap' | 'blocked';

export type KarCoverageSlotState =
  | 'met'
  | 'unadmitted'
  | 'admitted-but-uncovered'
  | 'not-required'
  | 'not-evaluated';

export type KarCoverageSlot = {
  frontier: Frontier;
  slot: KarCoverageSlotState;
  unadmittedTokens: string[];
};

export type KarCoverageCaseInput = {
  id: string;
  proposition: string;
  plan: unknown;
};

export type KarCoverageDomainPack = {
  id: string;
  version: string;
  root: string;
};

export type KarCoverageCase = {
  id: string;
  proposition: string;
  status: Status;
  disposition: KarCoverageDisposition;
  statement: string;
  planRoot: string;
  karRoot: string;
  slots: KarCoverageSlot[];
  /** Copied from the certificate, including covered 0 on an unsatisfied decision. */
  coverage: Decision['coverage'];
  certificate: KarResult;
};

export type KarCoverageManifest = {
  format: typeof KAR_COVERAGE_FORMAT;
  coverageRoot: string;
  semanticRoot: string;
  knowledgeRoot: string;
  stateRoot: string | null;
  counts: { cases: number; met: number; gap: number; blocked: number };
  caseRoots: {
    id: string;
    planRoot: string;
    karRoot: string;
    disposition: KarCoverageDisposition;
  }[];
  maxCases: typeof KAR_COVERAGE_MAX_CASES;
  domainPack: KarCoverageDomainPack | null;
};

export type KarCoverageReport = {
  format: typeof KAR_COVERAGE_FORMAT;
  experimental: true;
  image: {
    stateRoot: string | null;
    knowledgeRoot: string;
    objectRoot: string | null;
    commitDigest: string | null;
  };
  semanticRoot: string;
  domainPack: KarCoverageDomainPack | null;
  maxCases: typeof KAR_COVERAGE_MAX_CASES;
  counts: KarCoverageManifest['counts'];
  cases: KarCoverageCase[];
  manifest: KarCoverageManifest;
};

export function karCoverageStatement(status: Status): string {
  return karDossierStatusStatement(status);
}

/**
 * Evaluate every case on one session.
 * Case order does not change CoverageRoot. Rows are emitted sorted by id.
 */
export function createKarCoverage(input: {
  image: KarImageInput;
  graph: unknown;
  cases: readonly KarCoverageCaseInput[];
  domainPack?: KarCoverageDomainPack | null;
}): KarCoverageReport {
  if (!isRecord(input)) {
    throw invalid('input', 'Coverage input must be a plain object.');
  }
  const rawImage = readOwnData(
    input,
    'image',
    'image',
    'Coverage image must be an own data property.'
  ) as KarImageInput;
  const rawGraph = readOwnData(
    input,
    'graph',
    'graph',
    'Coverage graph must be an own data property.'
  );
  const rawCases = readOwnData(
    input,
    'cases',
    'cases',
    'Coverage cases must be an own data property.'
  );
  const rawDomainPack = readOptionalOwnData(
    input,
    'domainPack',
    'domainPack',
    'Coverage domainPack must be an own data property.'
  );
  const domainPack = readDomainPack(rawDomainPack);
  const cases = normalizeCases(rawCases);
  const session = createKarSession({ image: rawImage, graph: rawGraph });
  const rows = cases.map((item) => evaluateCase(session, item));
  const counts = countRows(rows);
  const image = {
    stateRoot: session.image.stateRoot,
    knowledgeRoot: session.image.knowledgeRoot,
    objectRoot: session.image.objectRoot,
    commitDigest: session.image.commitDigest,
  };
  const coverageRoot = digest({
    domain: KAR_COVERAGE_FORMAT,
    format: KAR_COVERAGE_FORMAT,
    image,
    semanticRoot: session.roots.semanticRoot,
    domainPack,
    maxCases: KAR_COVERAGE_MAX_CASES,
    cases: rows.map((row) => ({
      id: row.id,
      proposition: row.proposition,
      status: row.status,
      disposition: row.disposition,
      planRoot: row.planRoot,
      karRoot: row.karRoot,
      slots: row.slots.map((slot) => ({
        frontier: slot.frontier,
        slot: slot.slot,
        unadmittedTokens: slot.unadmittedTokens,
      })),
    })),
  });
  const manifest: KarCoverageManifest = {
    format: KAR_COVERAGE_FORMAT,
    coverageRoot,
    semanticRoot: session.roots.semanticRoot,
    knowledgeRoot: image.knowledgeRoot,
    stateRoot: image.stateRoot,
    counts,
    caseRoots: rows.map((row) => ({
      id: row.id,
      planRoot: row.planRoot,
      karRoot: row.karRoot,
      disposition: row.disposition,
    })),
    maxCases: KAR_COVERAGE_MAX_CASES,
    domainPack,
  };
  return {
    format: KAR_COVERAGE_FORMAT,
    experimental: true,
    image,
    semanticRoot: session.roots.semanticRoot,
    domainPack,
    maxCases: KAR_COVERAGE_MAX_CASES,
    counts,
    cases: rows,
    manifest,
  };
}

/**
 * Recompute the report from the image, the sidecar, and the case inputs.
 * domainPack comes from those inputs. A claimed report cannot supply its own root.
 */
export function verifyKarCoverage(input: {
  image: KarImageInput;
  graph: unknown;
  cases: unknown;
  domainPack?: KarCoverageDomainPack | null;
  manifest: unknown;
  report: unknown;
  rendering?: string;
}): KarVerification {
  let rawImage: KarImageInput;
  let rawGraph: unknown;
  let rawCases: unknown;
  let rawDomainPack: unknown;
  let rawManifest: unknown;
  let rawReport: unknown;
  let rawRendering: unknown;
  let actual: KarCoverageReport;
  try {
    if (!isRecord(input)) {
      return {
        ok: false,
        code: 'KAR_COVERAGE_INVALID',
        reason: 'Coverage verification input must be a plain object.',
      };
    }
    rawImage = readOwnData(
      input,
      'image',
      'image',
      'Coverage image must be an own data property.'
    ) as KarImageInput;
    rawGraph = readOwnData(
      input,
      'graph',
      'graph',
      'Coverage graph must be an own data property.'
    );
    rawCases = readOwnData(
      input,
      'cases',
      'cases',
      'Coverage cases must be an own data property.'
    );
    rawDomainPack = readOptionalOwnData(
      input,
      'domainPack',
      'domainPack',
      'Coverage domainPack must be an own data property.'
    );
    rawManifest = readOwnData(
      input,
      'manifest',
      'manifest',
      'Coverage manifest must be an own data property.'
    );
    rawReport = readOwnData(
      input,
      'report',
      'report',
      'Coverage report must be an own data property.'
    );
    rawRendering = readOptionalOwnData(
      input,
      'rendering',
      'rendering',
      'Coverage rendering must be an own data property.'
    );
    if (!safeIsArray(rawCases)) {
      return {
        ok: false,
        code: 'KAR_COVERAGE_INVALID',
        reason: 'Coverage cases must be an array.',
      };
    }
    actual = createKarCoverage({
      image: rawImage,
      graph: rawGraph,
      cases: rawCases as KarCoverageCaseInput[],
      domainPack: rawDomainPack as KarCoverageDomainPack | null | undefined,
    });
  } catch (error) {
    if (error instanceof KarError)
      return { ok: false, code: error.code, reason: error.message };
    return {
      ok: false,
      code: 'KAR_COVERAGE_INVALID',
      reason: 'Coverage verification input is invalid.',
    };
  }
  if (!isRecord(rawManifest)) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'coverage manifest mismatch',
    };
  }
  let manifestCanonical: string;
  try {
    manifestCanonical = canonicalize(rawManifest);
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'coverage manifest mismatch',
    };
  }
  if (manifestCanonical !== canonicalize(actual.manifest)) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'coverage manifest mismatch',
    };
  }
  if (!isRecord(rawReport)) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'coverage report mismatch',
    };
  }
  let reportCanonical: string;
  try {
    reportCanonical = canonicalize(rawReport);
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'coverage report mismatch',
    };
  }
  if (reportCanonical !== canonicalize(actual)) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'coverage report mismatch',
    };
  }
  if (rawRendering !== undefined) {
    if (
      typeof rawRendering !== 'string' ||
      rawRendering !== renderKarCoverage(actual)
    ) {
      return {
        ok: false,
        code: 'KAR_RESULT_MISMATCH',
        reason: 'coverage rendering mismatch',
      };
    }
  }
  return { ok: true, code: 'VERIFIED', reason: '' };
}

export function renderKarCoverage(report: KarCoverageReport): string {
  if (!isRecord(report)) {
    throw invalid('report', 'Coverage report must be a plain object.');
  }
  const lines: string[] = [];
  lines.push('EVIDENCE COVERAGE');
  lines.push(`format ${report.format}`);
  lines.push(`CoverageRoot ${report.manifest.coverageRoot}`);
  lines.push(`SemanticRoot ${report.semanticRoot}`);
  lines.push(`KnowledgeRoot ${report.image.knowledgeRoot}`);
  if (report.image.stateRoot)
    lines.push(`V5StateRoot ${report.image.stateRoot}`);
  lines.push(
    report.domainPack
      ? `DomainPack ${report.domainPack.id} ${report.domainPack.version} ${report.domainPack.root}`
      : 'DomainPack (none)'
  );
  lines.push(
    `cases ${report.counts.cases} met ${report.counts.met} gap ${report.counts.gap} blocked ${report.counts.blocked}`
  );
  for (const row of report.cases) {
    lines.push('');
    lines.push(`CASE ${row.id}`);
    lines.push('PROPOSITION');
    lines.push(row.proposition);
    lines.push('STATUS');
    lines.push(row.status);
    lines.push(row.statement);
    lines.push(`DISPOSITION ${row.disposition}`);
    lines.push(`PlanRoot ${row.planRoot}`);
    lines.push(`KARRoot ${row.karRoot}`);
    lines.push('SLOTS');
    for (const slot of row.slots) {
      const tokens =
        slot.unadmittedTokens.length > 0
          ? ` ${slot.unadmittedTokens.join(' ')}`
          : '';
      lines.push(`${slot.frontier} ${slot.slot}${tokens}`);
    }
    lines.push('COVERAGE');
    for (const frontier of FRONTIERS) {
      const pair = row.coverage[frontier];
      lines.push(
        `${frontier} covered ${pair.covered} required ${pair.required}`
      );
    }
  }
  lines.push('');
  lines.push('HOW TO VERIFY');
  lines.push(
    'Recompute this report from the Knowledge Image, the Committed Evidence Graph, and the cases.'
  );
  lines.push('knolo kar coverage verify <coverage-directory>');
  lines.push(
    'A change to the report, the manifest, or this rendering fails closed.'
  );
  lines.push(
    'met means the declared evidence requirements were satisfied. It does not prove the proposition.'
  );
  lines.push(
    'gap means those requirements were not satisfied. It does not mean the proposition is false.'
  );
  lines.push(
    'blocked means this plan did not decide. It is not a knowledge gap.'
  );
  lines.push('This report is not a completeness claim.');
  lines.push('');
  return lines.join('\n');
}

function evaluateCase(
  session: KarSession,
  item: KarCoverageCaseInput
): KarCoverageCase {
  const evaluation = evaluateKar(session, {
    proposition: item.proposition,
    plan: item.plan,
  });
  const disposition = dispositionOf(evaluation.status);
  return {
    id: item.id,
    proposition: item.proposition,
    status: evaluation.status,
    disposition,
    statement: karCoverageStatement(evaluation.status),
    planRoot: evaluation.certificate.roots.planRoot,
    karRoot: evaluation.certificate.roots.karRoot,
    slots: slotsFor(
      session,
      item.proposition,
      evaluation.plan,
      evaluation.status,
      disposition
    ),
    coverage: evaluation.certificate.decision.coverage,
    certificate: evaluation.certificate,
  };
}

function slotsFor(
  session: KarSession,
  proposition: string,
  plan: Plan | null,
  status: Status,
  disposition: KarCoverageDisposition
): KarCoverageSlot[] {
  if (!plan || !closureDecided(status)) return notEvaluatedSlots();
  const resolved = resolveAnchor(proposition, session.nodeById, plan.anchor);
  if (
    plan.anchor.mode === 'recompute' &&
    plan.anchor.procedure !== 'member-id-v1'
  )
    return notEvaluatedSlots();
  if (resolved.rejected) return notEvaluatedSlots();
  const closed = closeFrontiers(
    session.graph,
    plan,
    resolved.commitment.nodes,
    session.indexes
  );
  if (!closed.ok) return notEvaluatedSlots();
  return FRONTIERS.map((frontier) =>
    slotFor(frontier, plan, closed.admissions, disposition, status)
  );
}

function passesFloor(
  covered: number,
  required: number,
  micros: number
): boolean {
  if (required === 0) return true;
  return BigInt(covered) * 1_000_000n >= BigInt(micros) * BigInt(required);
}

function slotFor(
  frontier: Frontier,
  plan: Plan,
  admissions: readonly Admission[],
  disposition: KarCoverageDisposition,
  status: Status
): KarCoverageSlot {
  const required = plan.requirements[frontier];
  const floor = floorMicros(plan.floors[frontier]) ?? 0;
  // A zero floor demands nothing in any mode; an empty requirements list
  // demands nothing in requirements mode, whatever the floor string says.
  if (
    floor === 0 ||
    (plan.coverageMode === 'requirements' && required.length === 0)
  ) {
    return { frontier, slot: 'not-required', unadmittedTokens: [] };
  }
  if (disposition === 'met')
    return { frontier, slot: 'met', unadmittedTokens: [] };
  if (plan.coverageMode === 'nonempty') {
    const applicable = admissions.some(
      (admission) =>
        admission.frontier === frontier && admission.applicable === true
    );
    if (!passesFloor(applicable ? 1 : 0, 1, floor))
      return { frontier, slot: 'unadmitted', unadmittedTokens: [] };
    if (disposition === 'gap' || status === 'SEARCH_BOUND_EXCEEDED') {
      return { frontier, slot: 'admitted-but-uncovered', unadmittedTokens: [] };
    }
    return { frontier, slot: 'not-evaluated', unadmittedTokens: [] };
  }
  const admitted = admittedTokens(admissions, frontier);
  const unadmittedTokens = missingTokens(required, admitted);
  const admittedRequired = required.filter((token) =>
    admitted.has(token)
  ).length;
  if (!passesFloor(admittedRequired, required.length, floor))
    return { frontier, slot: 'unadmitted', unadmittedTokens };
  if (disposition === 'gap' || status === 'SEARCH_BOUND_EXCEEDED') {
    return { frontier, slot: 'admitted-but-uncovered', unadmittedTokens: [] };
  }
  return { frontier, slot: 'not-evaluated', unadmittedTokens: [] };
}

function admittedTokens(
  admissions: readonly Admission[],
  frontier: Frontier
): Set<string> {
  const tokens = new Set<string>();
  for (const admission of admissions) {
    if (admission.frontier !== frontier || admission.applicable !== true)
      continue;
    for (const token of admission.requirements) tokens.add(token);
  }
  return tokens;
}

function missingTokens(
  required: readonly string[],
  admitted: ReadonlySet<string>
): string[] {
  const missing = new Set<string>();
  for (const token of required) {
    if (!admitted.has(token)) missing.add(token);
  }
  return [...missing].sort(compareText);
}

function notEvaluatedSlots(): KarCoverageSlot[] {
  return FRONTIERS.map((frontier) => ({
    frontier,
    slot: 'not-evaluated',
    unadmittedTokens: [],
  }));
}

function closureDecided(status: Status): boolean {
  return (
    status === 'SATISFIED' ||
    status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS' ||
    status === 'SEARCH_BOUND_EXCEEDED'
  );
}

function dispositionOf(status: Status): KarCoverageDisposition {
  if (status === 'SATISFIED') return 'met';
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') return 'gap';
  return 'blocked';
}

function countRows(
  rows: readonly KarCoverageCase[]
): KarCoverageManifest['counts'] {
  const counts = { cases: rows.length, met: 0, gap: 0, blocked: 0 };
  for (const row of rows) counts[row.disposition] += 1;
  return counts;
}

function normalizeCases(input: unknown): KarCoverageCaseInput[] {
  if (!safeIsArray(input)) {
    throw invalid('cases', 'Coverage requires at least one case.');
  }
  let length: number;
  try {
    length = input.length;
  } catch {
    throw invalid('cases', 'Coverage cases length is unreadable.');
  }
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length <= 0
  ) {
    throw invalid('cases', 'Coverage requires at least one case.');
  }
  if (length > KAR_COVERAGE_MAX_CASES) {
    throw invalid(
      'cases',
      `Coverage accepts at most ${KAR_COVERAGE_MAX_CASES} cases.`
    );
  }
  const seen = new Set<string>();
  const cases: KarCoverageCaseInput[] = [];
  for (let index = 0; index < length; index += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      desc = Object.getOwnPropertyDescriptor(input, index);
    } catch {
      throw invalid(`cases[${index}]`, 'Coverage case entry is unreadable.');
    }
    if (!desc || 'get' in desc || 'set' in desc) {
      throw invalid(
        `cases[${index}]`,
        'Coverage cases must be a dense array of own data elements.'
      );
    }
    try {
      if (input.length !== length) {
        throw invalid(
          'cases',
          'Coverage cases array mutated during traversal.'
        );
      }
    } catch (error) {
      if (error instanceof KarError) throw error;
      throw invalid('cases', 'Coverage cases length is unreadable.');
    }
    const item = desc.value;
    if (!isRecord(item)) {
      throw invalid(`cases[${index}]`, 'Coverage case must be a plain object.');
    }
    const id = readOwnData(
      item,
      'id',
      `cases[${index}].id`,
      'Coverage case id must be an own data property.'
    );
    if (typeof id !== 'string' || !validToken(id, 128)) {
      throw invalid(
        `cases[${index}].id`,
        'Coverage case id must be a token of at most 128 characters.'
      );
    }
    if (seen.has(id))
      throw invalid(
        `cases[${index}].id`,
        `Coverage case id "${id}" is duplicated.`
      );
    seen.add(id);
    const proposition = readOwnData(
      item,
      'proposition',
      `cases[${index}].proposition`,
      'Coverage proposition must be an own data property.'
    );
    if (
      typeof proposition !== 'string' ||
      proposition.length === 0 ||
      hasControl(proposition) ||
      hasLoneSurrogate(proposition)
    ) {
      throw invalid(
        `cases[${index}].proposition`,
        'Coverage proposition must be a non-empty string without control characters.'
      );
    }
    const plan = readOwnData(
      item,
      'plan',
      `cases[${index}].plan`,
      'Coverage case plan must be an own data property.'
    );
    cases.push({ id, proposition, plan });
  }
  cases.sort((left, right) => compareText(left.id, right.id));
  return cases;
}

function readDomainPack(value: unknown): KarCoverageDomainPack | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    throw invalid(
      'domainPack',
      'Domain pack identity accepts only id, version, and root.'
    );
  }
  let present: (string | symbol)[];
  try {
    present = Reflect.ownKeys(value);
  } catch {
    throw invalid(
      'domainPack',
      'Domain pack identity accepts only id, version, and root.'
    );
  }
  if (present.length !== 3) {
    throw invalid(
      'domainPack',
      'Domain pack identity accepts only id, version, and root.'
    );
  }
  let idDesc: PropertyDescriptor | undefined;
  let versionDesc: PropertyDescriptor | undefined;
  let rootDesc: PropertyDescriptor | undefined;
  try {
    idDesc = Object.getOwnPropertyDescriptor(value, 'id');
    versionDesc = Object.getOwnPropertyDescriptor(value, 'version');
    rootDesc = Object.getOwnPropertyDescriptor(value, 'root');
  } catch {
    throw invalid(
      'domainPack',
      'Domain pack identity accepts only id, version, and root.'
    );
  }
  if (
    !idDesc ||
    'get' in idDesc ||
    'set' in idDesc ||
    !idDesc.enumerable ||
    !versionDesc ||
    'get' in versionDesc ||
    'set' in versionDesc ||
    !versionDesc.enumerable ||
    !rootDesc ||
    'get' in rootDesc ||
    'set' in rootDesc ||
    !rootDesc.enumerable
  ) {
    throw invalid(
      'domainPack',
      'Domain pack identity accepts only id, version, and root.'
    );
  }
  const id = idDesc.value;
  if (typeof id !== 'string' || !validToken(id, 128)) {
    throw invalid(
      'domainPack.id',
      'Domain pack id must be a token of at most 128 characters.'
    );
  }
  const version = versionDesc.value;
  if (typeof version !== 'string' || !validToken(version, 128)) {
    throw invalid(
      'domainPack.version',
      'Domain pack version must be a token of at most 128 characters.'
    );
  }
  const root = rootDesc.value;
  if (typeof root !== 'string' || !/^sha256-[0-9a-f]{64}$/.test(root)) {
    throw invalid(
      'domainPack.root',
      'Domain pack root must be a sha256 digest.'
    );
  }
  return { id, version, root };
}

function invalid(path: string, message: string): KarError {
  return new KarError('KAR_COVERAGE_INVALID', message, [
    { code: 'KAR_COVERAGE_INVALID', path, message },
  ]);
}

function validToken(value: string, max: number): boolean {
  return (
    value.length > 0 &&
    value.length <= max &&
    !hasControl(value) &&
    !hasLoneSurrogate(value) &&
    !/\s/u.test(value)
  );
}

function hasLoneSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || safeIsArray(value)) return false;
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnData(
  record: Record<string, unknown>,
  key: string,
  path: string,
  message: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw invalid(path, message);
  }
  if (!desc || 'get' in desc || 'set' in desc) {
    throw invalid(path, message);
  }
  return desc.value;
}

function readOptionalOwnData(
  record: Record<string, unknown>,
  key: string,
  path: string,
  message: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw invalid(path, message);
  }
  if (!desc) return undefined;
  if ('get' in desc || 'set' in desc) {
    throw invalid(path, message);
  }
  return desc.value;
}
