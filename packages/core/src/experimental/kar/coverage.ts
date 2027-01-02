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
    const karError = extractKarError(error);
    if (karError) {
      return { ok: false, code: karError.code, reason: karError.reason };
    }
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

const VALID_STATUSES = new Set<string>([
  'SATISFIED',
  'UNSATISFIED_EVIDENCE_REQUIREMENTS',
  'SEARCH_BOUND_EXCEEDED',
  'CLOSURE_BOUND_EXCEEDED',
  'ANCHOR_REJECTED',
  'GRAPH_NOT_BOUND',
  'GRAPH_INVALID',
  'PLAN_INVALID',
]);
const VALID_DISPOSITIONS = new Set<string>(['met', 'gap', 'blocked']);
const VALID_FRONTIERS = new Set<string>(FRONTIERS);
const VALID_SLOT_STATES = new Set<string>([
  'met',
  'unadmitted',
  'admitted-but-uncovered',
  'not-required',
  'not-evaluated',
]);
const MAX_RENDER_SLOTS = 64;
const MAX_RENDER_UNADMITTED_TOKENS = 1024;

function readNonEmptyString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  message: string
): string {
  const value = readOwnData(record, key, path, message);
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    hasControl(value) ||
    hasLoneSurrogate(value)
  ) {
    throw invalid(path, message);
  }
  return value;
}

function readNonNegativeSafeInt(
  record: Record<string, unknown>,
  key: string,
  path: string,
  message: string
): number {
  const value = readOwnData(record, key, path, message);
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw invalid(path, message);
  }
  return value;
}

function snapshotDenseOwnDataArray(
  value: unknown,
  path: string,
  maxLength: number,
  message: string
): unknown[] {
  if (!safeIsArray(value)) {
    throw invalid(path, message);
  }
  let length: unknown;
  try {
    length = value.length;
  } catch {
    throw invalid(path, message);
  }
  if (!isSafeArrayLength(length, maxLength)) {
    throw invalid(path, message);
  }
  const out: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      if (!Object.is(value.length, length)) {
        throw invalid(path, `${path} array mutated during traversal.`);
      }
      desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(value, index);
    } catch (error) {
      if (isKarError(error)) throw error;
      throw invalid(`${path}[${index}]`, message);
    }
    if (!desc || hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
      throw invalid(`${path}[${index}]`, message);
    }
    try {
      if (!Object.is(value.length, length)) {
        throw invalid(path, `${path} array mutated during traversal.`);
      }
    } catch (error) {
      if (isKarError(error)) throw error;
      throw invalid(path, message);
    }
    out.push(desc.value);
  }
  try {
    if (!Object.is(value.length, length)) {
      throw invalid(path, `${path} array mutated during traversal.`);
    }
  } catch (error) {
    if (isKarError(error)) throw error;
    throw invalid(path, message);
  }
  return out;
}

type RenderCaseSnapshot = {
  id: string;
  proposition: string;
  status: string;
  statement: string;
  disposition: string;
  planRoot: string;
  karRoot: string;
  slots: Array<{ frontier: string; slot: string; unadmittedTokens: string[] }>;
  coverage: Array<{ frontier: Frontier; covered: number; required: number }>;
};

export function renderKarCoverage(report: KarCoverageReport): string {
  if (!isRecord(report)) {
    throw invalid('report', 'Coverage report must be a plain object.');
  }
  const format = readOwnData(
    report,
    'format',
    'report.format',
    'Coverage report format must be kar-coverage-report-1.'
  );
  if (format !== KAR_COVERAGE_FORMAT) {
    throw invalid(
      'report.format',
      'Coverage report format must be kar-coverage-report-1.'
    );
  }
  const rawManifest = readOwnData(
    report,
    'manifest',
    'report.manifest',
    'Coverage report manifest must be a plain object.'
  );
  if (!isRecord(rawManifest)) {
    throw invalid(
      'report.manifest',
      'Coverage report manifest must be a plain object.'
    );
  }
  const coverageRoot = readNonEmptyString(
    rawManifest,
    'coverageRoot',
    'report.manifest.coverageRoot',
    'Coverage report manifest.coverageRoot must be a non-empty string.'
  );
  const semanticRoot = readNonEmptyString(
    report,
    'semanticRoot',
    'report.semanticRoot',
    'Coverage report semanticRoot must be a non-empty string.'
  );
  const rawImage = readOwnData(
    report,
    'image',
    'report.image',
    'Coverage report image must be a plain object.'
  );
  if (!isRecord(rawImage)) {
    throw invalid(
      'report.image',
      'Coverage report image must be a plain object.'
    );
  }
  const knowledgeRoot = readNonEmptyString(
    rawImage,
    'knowledgeRoot',
    'report.image.knowledgeRoot',
    'Coverage report image.knowledgeRoot must be a non-empty string.'
  );
  const rawStateRoot = readOptionalOwnData(
    rawImage,
    'stateRoot',
    'report.image.stateRoot',
    'Coverage report image.stateRoot must be a string or null.'
  );
  let stateRoot: string | null = null;
  if (rawStateRoot !== undefined && rawStateRoot !== null) {
    if (
      typeof rawStateRoot !== 'string' ||
      hasControl(rawStateRoot) ||
      hasLoneSurrogate(rawStateRoot)
    ) {
      throw invalid(
        'report.image.stateRoot',
        'Coverage report image.stateRoot must be a string or null.'
      );
    }
    stateRoot = rawStateRoot;
  }
  const rawDomainPack = readOptionalOwnData(
    report,
    'domainPack',
    'report.domainPack',
    'Coverage report domainPack must be an own data property.'
  );
  const domainPack = readDomainPack(rawDomainPack);
  const rawCounts = readOwnData(
    report,
    'counts',
    'report.counts',
    'Coverage report counts must be a plain object.'
  );
  if (!isRecord(rawCounts)) {
    throw invalid(
      'report.counts',
      'Coverage report counts must be a plain object.'
    );
  }
  const countCases = readNonNegativeSafeInt(
    rawCounts,
    'cases',
    'report.counts.cases',
    'Coverage report counts.cases must be a non-negative integer.'
  );
  const countMet = readNonNegativeSafeInt(
    rawCounts,
    'met',
    'report.counts.met',
    'Coverage report counts.met must be a non-negative integer.'
  );
  const countGap = readNonNegativeSafeInt(
    rawCounts,
    'gap',
    'report.counts.gap',
    'Coverage report counts.gap must be a non-negative integer.'
  );
  const countBlocked = readNonNegativeSafeInt(
    rawCounts,
    'blocked',
    'report.counts.blocked',
    'Coverage report counts.blocked must be a non-negative integer.'
  );
  const rawCases = readOwnData(
    report,
    'cases',
    'report.cases',
    'Coverage report cases must be a dense array.'
  );
  const snappedCases = snapshotDenseOwnDataArray(
    rawCases,
    'report.cases',
    KAR_COVERAGE_MAX_CASES,
    'Coverage report cases must be a dense array of plain objects.'
  );
  const rows: RenderCaseSnapshot[] = [];
  for (let i = 0; i < snappedCases.length; i += 1) {
    const rawRow = snappedCases[i];
    const rowPath = `report.cases[${i}]`;
    if (!isRecord(rawRow)) {
      throw invalid(rowPath, 'Coverage report case must be a plain object.');
    }
    const id = readNonEmptyString(
      rawRow,
      'id',
      `${rowPath}.id`,
      'Coverage report case id must be a non-empty string.'
    );
    const proposition = readNonEmptyString(
      rawRow,
      'proposition',
      `${rowPath}.proposition`,
      'Coverage report case proposition must be a non-empty string.'
    );
    const status = readNonEmptyString(
      rawRow,
      'status',
      `${rowPath}.status`,
      'Coverage report case status must be a valid KAR status.'
    );
    if (!VALID_STATUSES.has(status)) {
      throw invalid(
        `${rowPath}.status`,
        'Coverage report case status must be a valid KAR status.'
      );
    }
    const statement = readNonEmptyString(
      rawRow,
      'statement',
      `${rowPath}.statement`,
      'Coverage report case statement must be a non-empty string.'
    );
    const disposition = readNonEmptyString(
      rawRow,
      'disposition',
      `${rowPath}.disposition`,
      'Coverage report case disposition must be met, gap, or blocked.'
    );
    if (!VALID_DISPOSITIONS.has(disposition)) {
      throw invalid(
        `${rowPath}.disposition`,
        'Coverage report case disposition must be met, gap, or blocked.'
      );
    }
    const planRoot = readNonEmptyString(
      rawRow,
      'planRoot',
      `${rowPath}.planRoot`,
      'Coverage report case planRoot must be a non-empty string.'
    );
    const karRoot = readNonEmptyString(
      rawRow,
      'karRoot',
      `${rowPath}.karRoot`,
      'Coverage report case karRoot must be a non-empty string.'
    );
    const rawSlots = readOwnData(
      rawRow,
      'slots',
      `${rowPath}.slots`,
      'Coverage report case slots must be a dense array.'
    );
    const snappedSlots = snapshotDenseOwnDataArray(
      rawSlots,
      `${rowPath}.slots`,
      MAX_RENDER_SLOTS,
      'Coverage report case slots must be a dense array.'
    );
    const slots: RenderCaseSnapshot['slots'] = [];
    for (let s = 0; s < snappedSlots.length; s += 1) {
      const rawSlot = snappedSlots[s];
      const slotPath = `${rowPath}.slots[${s}]`;
      if (!isRecord(rawSlot)) {
        throw invalid(slotPath, 'Coverage report slot must be a plain object.');
      }
      const frontier = readNonEmptyString(
        rawSlot,
        'frontier',
        `${slotPath}.frontier`,
        'Coverage report slot frontier must be a valid frontier.'
      );
      if (!VALID_FRONTIERS.has(frontier)) {
        throw invalid(
          `${slotPath}.frontier`,
          'Coverage report slot frontier must be a valid frontier.'
        );
      }
      const slotState = readNonEmptyString(
        rawSlot,
        'slot',
        `${slotPath}.slot`,
        'Coverage report slot state is invalid.'
      );
      if (!VALID_SLOT_STATES.has(slotState)) {
        throw invalid(
          `${slotPath}.slot`,
          'Coverage report slot state is invalid.'
        );
      }
      const rawTokens = readOwnData(
        rawSlot,
        'unadmittedTokens',
        `${slotPath}.unadmittedTokens`,
        'Coverage report slot unadmittedTokens must be a dense string array.'
      );
      const snappedTokens = snapshotDenseOwnDataArray(
        rawTokens,
        `${slotPath}.unadmittedTokens`,
        MAX_RENDER_UNADMITTED_TOKENS,
        'Coverage report slot unadmittedTokens must be a dense string array.'
      );
      const unadmittedTokens: string[] = [];
      for (let t = 0; t < snappedTokens.length; t += 1) {
        const token = snappedTokens[t];
        if (
          typeof token !== 'string' ||
          token.length === 0 ||
          hasControl(token) ||
          hasLoneSurrogate(token)
        ) {
          throw invalid(
            `${slotPath}.unadmittedTokens[${t}]`,
            'Coverage report unadmitted token must be a non-empty string.'
          );
        }
        unadmittedTokens.push(token);
      }
      slots.push({ frontier, slot: slotState, unadmittedTokens });
    }
    const rawCoverage = readOwnData(
      rawRow,
      'coverage',
      `${rowPath}.coverage`,
      'Coverage report case coverage must be a plain object.'
    );
    if (!isRecord(rawCoverage)) {
      throw invalid(
        `${rowPath}.coverage`,
        'Coverage report case coverage must be a plain object.'
      );
    }
    const coverage: RenderCaseSnapshot['coverage'] = [];
    for (const frontier of FRONTIERS) {
      const pairPath = `${rowPath}.coverage.${frontier}`;
      const rawPair = readOwnData(
        rawCoverage,
        frontier,
        pairPath,
        `Coverage report missing coverage entry for ${frontier}.`
      );
      if (!isRecord(rawPair)) {
        throw invalid(
          pairPath,
          `Coverage report coverage entry for ${frontier} must be a plain object.`
        );
      }
      const covered = readNonNegativeSafeInt(
        rawPair,
        'covered',
        `${pairPath}.covered`,
        'Coverage report covered count must be a non-negative integer.'
      );
      const required = readNonNegativeSafeInt(
        rawPair,
        'required',
        `${pairPath}.required`,
        'Coverage report required count must be a non-negative integer.'
      );
      coverage.push({ frontier, covered, required });
    }
    rows.push({
      id,
      proposition,
      status,
      statement,
      disposition,
      planRoot,
      karRoot,
      slots,
      coverage,
    });
  }

  const lines: string[] = [];
  lines.push('EVIDENCE COVERAGE');
  lines.push(`format ${format}`);
  lines.push(`CoverageRoot ${coverageRoot}`);
  lines.push(`SemanticRoot ${semanticRoot}`);
  lines.push(`KnowledgeRoot ${knowledgeRoot}`);
  if (stateRoot) lines.push(`V5StateRoot ${stateRoot}`);
  lines.push(
    domainPack
      ? `DomainPack ${domainPack.id} ${domainPack.version} ${domainPack.root}`
      : 'DomainPack (none)'
  );
  lines.push(
    `cases ${countCases} met ${countMet} gap ${countGap} blocked ${countBlocked}`
  );
  for (const row of rows) {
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
    for (const pair of row.coverage) {
      lines.push(
        `${pair.frontier} covered ${pair.covered} required ${pair.required}`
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
    length <= 0 ||
    Object.is(length, -0)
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
      if (!Object.is(input.length, length)) {
        throw invalid(
          'cases',
          'Coverage cases array mutated during traversal.'
        );
      }
      desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(input, index);
    } catch (error) {
      if (isKarError(error)) throw error;
      throw invalid(`cases[${index}]`, 'Coverage case entry is unreadable.');
    }
    if (!desc || hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
      throw invalid(
        `cases[${index}]`,
        'Coverage cases must be a dense array of own data elements.'
      );
    }
    try {
      if (!Object.is(input.length, length)) {
        throw invalid(
          'cases',
          'Coverage cases array mutated during traversal.'
        );
      }
    } catch (error) {
      if (isKarError(error)) throw error;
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
  try {
    if (!Object.is(input.length, length)) {
      throw invalid('cases', 'Coverage cases array mutated during traversal.');
    }
  } catch (error) {
    if (isKarError(error)) throw error;
    throw invalid('cases', 'Coverage cases length is unreadable.');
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
    hasOwn(idDesc, 'get') ||
    hasOwn(idDesc, 'set') ||
    !idDesc.enumerable ||
    !versionDesc ||
    hasOwn(versionDesc, 'get') ||
    hasOwn(versionDesc, 'set') ||
    !versionDesc.enumerable ||
    !rootDesc ||
    hasOwn(rootDesc, 'get') ||
    hasOwn(rootDesc, 'set') ||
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

type NodeUtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isAsyncFunction?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (name: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      return proc.getBuiltinModule('node:util')?.types;
    }
  } catch {
    // non-Node or restricted runtime
  }
  return undefined;
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  SYMBOL_TO_STRING_TAG
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const MAP_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Map().entries())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Set().values())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g))?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    const gen = (function* () {})();
    return OBJ_GET_PROTOTYPE_OF(gen)?.return as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function getProtoGetter(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return undefined;
    return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
  } catch {
    return undefined;
  }
}

function getProtoMethod(
  ctorName: string,
  prop: string
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    const fn = proto?.[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProbe(
  ctorName: string,
  prop: string,
  isGetter = false
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const intlObj = (
      globalThis as unknown as {
        Intl?: Record<string, { prototype?: Record<string, unknown> }>;
      }
    ).Intl;
    const proto = intlObj?.[ctorName]?.prototype;
    if (!proto) return undefined;
    if (isGetter) {
      return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
    }
    const fn = proto[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function collectHostBrandSymbols(): ReadonlyArray<symbol> {
  const syms = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response() : null),
    () =>
      typeof Request === 'function' ? new Request('http://localhost') : null,
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      // global unavailable in this runtime
    }
  }
  return [...syms];
}

function collectProtoSymbolGetters(ctorName: string): ReadonlyArray<Function> {
  const getters: Function[] = [];
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return getters;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return getters;
    for (const sym of Object.getOwnPropertySymbols(proto)) {
      const getter = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, sym)?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (throwsOnPlain) getters.push(getter);
    }
  } catch {
    // ignore unavailable constructor
  }
  return getters;
}

const HOST_BRAND_SYMBOLS = collectHostBrandSymbols();

const CORE_SLOT_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  ...(BIGINT_VALUE_OF
    ? ([[BIGINT_VALUE_OF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_SOURCE
    ? ([[REGEXP_SOURCE, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(ARRAY_BUFFER_BYTE_LENGTH
    ? ([[ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SHARED_ARRAY_BUFFER_BYTE_LENGTH
    ? ([[SHARED_ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(DATA_VIEW_BUFFER
    ? ([[DATA_VIEW_BUFFER, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(MAP_ITERATOR_NEXT
    ? ([[MAP_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SET_ITERATOR_NEXT
    ? ([[SET_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(GENERATOR_RETURN
    ? ([[GENERATOR_RETURN, []]] as Array<[Function, unknown[]]>)
    : []),
];

const EXTRA_HOST_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  ...(WEAK_REF_DEREF
    ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
  ...(ARRAY_ITERATOR_NEXT
    ? ([[ARRAY_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(STRING_ITERATOR_NEXT
    ? ([[STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_STRING_ITERATOR_NEXT
    ? ([[REGEXP_STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...([
    [getProtoGetter('DOMException', 'name'), []],
    [getProtoGetter('AbortController', 'signal'), []],
    [getProtoGetter('AbortSignal', 'aborted'), []],
    [getProtoGetter('URL', 'href'), []],
    [getProtoGetter('URLSearchParams', 'size'), []],
    [getProtoMethod('URLSearchParams', 'entries'), []],
    [
      getProtoMethod('EventTarget', 'removeEventListener'),
      ['__knolo_probe__', NOOP],
    ],
    [getProtoGetter('Event', 'type'), []],
    [getProtoMethod('Headers', 'has'), ['x']],
    ...collectProtoSymbolGetters('Headers').map(
      (getter) => [getter, []] as [Function, unknown[]]
    ),
    [getProtoMethod('FormData', 'has'), ['x']],
    [getProtoGetter('Response', 'status'), []],
    [getProtoGetter('Request', 'url'), []],
    [getProtoGetter('Blob', 'size'), []],
    [getProtoGetter('TextEncoder', 'encoding'), []],
    [getProtoGetter('TextDecoder', 'encoding'), []],
    [getProtoGetter('ReadableStream', 'locked'), []],
    [getProtoGetter('WritableStream', 'locked'), []],
    [getProtoGetter('TransformStream', 'readable'), []],
    [getIntlProbe('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('NumberFormat', 'resolvedOptions'), []],
    [getIntlProbe('Collator', 'resolvedOptions'), []],
    [getIntlProbe('PluralRules', 'resolvedOptions'), []],
    [getIntlProbe('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('ListFormat', 'resolvedOptions'), []],
    [getIntlProbe('Segmenter', 'resolvedOptions'), []],
    [getIntlProbe('DisplayNames', 'resolvedOptions'), []],
    [getIntlProbe('Locale', 'baseName', true), []],
  ].filter(([fn]) => typeof fn === 'function') as Array<[Function, unknown[]]>),
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeIsArrayBufferView(value: unknown): boolean {
  try {
    return ARRAY_BUFFER_IS_VIEW(value);
  } catch {
    return false;
  }
}

function hasNodeUtilBrand(value: object): boolean {
  const types = NODE_UTIL_TYPES;
  if (!types) return false;
  try {
    if (types.isPromise?.(value)) {
      try {
        REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      } catch {
        // ignore hostile species constructor
      }
      return true;
    }
    return Boolean(
      types.isNativeError?.(value) ||
      types.isDate?.(value) ||
      types.isMap?.(value) ||
      types.isSet?.(value) ||
      types.isWeakMap?.(value) ||
      types.isWeakSet?.(value) ||
      types.isRegExp?.(value) ||
      types.isAnyArrayBuffer?.(value) ||
      types.isArrayBufferView?.(value) ||
      types.isBoxedPrimitive?.(value) ||
      types.isArgumentsObject?.(value) ||
      types.isMapIterator?.(value) ||
      types.isSetIterator?.(value) ||
      types.isGeneratorObject?.(value) ||
      types.isAsyncFunction?.(value) ||
      types.isExternal?.(value) ||
      types.isModuleNamespaceObject?.(value) ||
      types.isKeyObject?.(value) ||
      types.isCryptoKey?.(value)
    );
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  for (const sym of HOST_BRAND_SYMBOLS) {
    if (hasOwn(value, sym)) return true;
  }
  if (hasNodeUtilBrand(value)) return true;
  const errCtor = Error as unknown as { stackTraceLimit?: number };
  let savedLimit: number | undefined;
  let canSuppressStack = false;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
    if (
      desc &&
      !hasOwn(desc, 'get') &&
      !hasOwn(desc, 'set') &&
      desc.writable === true
    ) {
      savedLimit = errCtor.stackTraceLimit;
      errCtor.stackTraceLimit = 0;
      canSuppressStack = true;
    }
  } catch {
    canSuppressStack = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      if (TYPED_ARRAY_TO_STRING_TAG) {
        try {
          if (
            REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
          ) {
            return true;
          }
        } catch {
          // not a TypedArray
        }
      }
      for (const [fn, args] of CORE_SLOT_PROBES) {
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          // not this built-in slot
        }
      }
    }
    for (const [fn, args] of EXTRA_HOST_PROBES) {
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        // not this host built-in slot
      }
    }
    return false;
  } finally {
    if (canSuppressStack) {
      try {
        errCtor.stackTraceLimit = savedLimit;
      } catch {
        // ignore restore errors
      }
    }
  }
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (safeIsArray(value) || safeIsArrayBufferView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, SYMBOL_TO_STRING_TAG)) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (SLOT_CLEARED_OBJECTS.has(value)) return true;
    if (hasBuiltinBrand(value)) return false;
    if (
      NODE_UTIL_TYPES !== undefined &&
      NODE_UTIL_TYPES.isProxy?.(value) === false
    ) {
      SLOT_CLEARED_OBJECTS.add(value);
    }
    return true;
  } catch {
    return false;
  }
}

function isSafeArrayLength(length: unknown, max: number): length is number {
  return (
    typeof length === 'number' &&
    Number.isSafeInteger(length) &&
    length >= 0 &&
    !Object.is(length, -0) &&
    length <= max
  );
}

function isKarError(error: unknown): boolean {
  try {
    return error instanceof KarError;
  } catch {
    return false;
  }
}

function extractKarError(
  error: unknown
): { code: string; reason: string } | null {
  try {
    if (!(error instanceof KarError)) return null;
    const code = error.code;
    const reason = error.message;
    if (
      typeof code !== 'string' ||
      code.length === 0 ||
      typeof reason !== 'string' ||
      reason.length === 0
    ) {
      return null;
    }
    return { code, reason };
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return isPlainObjectCore(value);
}

function readOwnData(
  record: Record<string, unknown>,
  key: string,
  path: string,
  message: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch {
    throw invalid(path, message);
  }
  if (!desc || hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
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
    desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch {
    throw invalid(path, message);
  }
  if (!desc) return undefined;
  if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
    throw invalid(path, message);
  }
  return desc.value;
}
