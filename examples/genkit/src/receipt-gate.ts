import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const PUBLISHED_CLI_PACKAGE = '@knolo/cli@6.2.11';
export const RECEIPT_INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check. It does not mean a claim is proven.';

export type AbstainReason =
  | 'AUDIT_UNAVAILABLE'
  | 'POLICY_DENIED'
  | 'MOUNT_UNVERIFIED'
  | 'NO_VERIFIED_EVIDENCE'
  | 'RECEIPT_MISSING'
  | 'RECEIPT_EXPORT_FAILED'
  | 'RECEIPT_VERIFY_FAILED'
  | 'RECEIPT_CITE_FAILED'
  | 'PACK_MISMATCH'
  | 'QUERY_MISMATCH'
  | 'EVIDENCE_NOT_IN_RECEIPT'
  | 'CALLER_NOT_REDACTED';

export interface PackPin {
  sha256: string;
  stateRoot: string;
}

export interface HitSpan {
  objectId: string;
  start: number;
  end: number;
}

export interface ReceiptVerifyReport {
  ok: true;
  version: 'knolo-receipt-bundle-v1';
  type: 'openclaw-knolo-query-v1';
  receiptId: string;
  byteSha256: string;
  stateRoot: string;
  principal: string;
  redactedCaller: boolean;
  integrity: 'record-and-replay';
  decision: string;
}

export interface VerifiedAnswerCitation {
  version: 'knolo-verified-answer-v1';
  bundleSha256: string;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
}

export interface KnoloCliInvocation {
  command: string;
  argsPrefix: string[];
}

export interface GateVerifiedResult {
  status: 'verified';
  receiptId: string;
  bundleSha256: string;
  verifyReport: ReceiptVerifyReport;
  citation: VerifiedAnswerCitation;
  disclaimer: string;
}

export interface GateAbstainResult {
  status: 'abstain';
  reason: AbstainReason;
  detail: string;
  verifyReport?: ReceiptVerifyReport;
  disclaimer: string;
}

export type ReceiptGateResult = GateVerifiedResult | GateAbstainResult;

export interface VerifyReceiptGateInput {
  bundlePath: string;
  packPath: string;
  expectedPack?: PackPin;
  expectedQuery?: string;
  expectedHit?: HitSpan;
  expectedExcerpt?: string;
  readbackExcerpt?: string;
  requireRedactedCaller?: boolean;
  cli?: KnoloCliInvocation;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

export function defaultKnoloCli(): KnoloCliInvocation {
  const envCommand = process.env.KNOLO_CLI_COMMAND?.trim();
  const envArgs = process.env.KNOLO_CLI_ARGS?.trim();
  if (envCommand) {
    const parsedArgs: unknown = envArgs ? JSON.parse(envArgs) : [];
    if (
      !Array.isArray(parsedArgs) ||
      !parsedArgs.every((item): item is string => typeof item === 'string')
    ) {
      throw new Error('KNOLO_CLI_ARGS must be a JSON array of strings.');
    }
    return { command: envCommand, argsPrefix: parsedArgs };
  }

  const localCli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
  const localCore = path.join(repoRoot, 'packages/core/dist/index.js');
  if (
    process.env.KNOLO_USE_PUBLISHED !== '1' &&
    existsSync(localCli) &&
    existsSync(localCore)
  ) {
    return {
      command: process.execPath,
      argsPrefix: [localCli],
    };
  }

  return {
    command: process.platform === 'win32' ? 'npx.cmd' : 'npx',
    argsPrefix: ['-y', PUBLISHED_CLI_PACKAGE],
  };
}

export async function runKnoloCli(
  args: string[],
  cli: KnoloCliInvocation = defaultKnoloCli()
): Promise<{ ok: true; stdout: string } | { ok: false; detail: string }> {
  try {
    const needsCmdShell =
      process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli.command);
    const { stdout } = await execFileAsync(
      cli.command,
      [...cli.argsPrefix, ...args],
      {
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024,
        windowsHide: true,
        ...(needsCmdShell ? { shell: true } : {}),
      }
    );
    return { ok: true, stdout: stdout.trim() };
  } catch (error) {
    const err = error as {
      stderr?: unknown;
      stdout?: unknown;
      message?: unknown;
    };
    const stderr = typeof err.stderr === 'string' ? err.stderr.trim() : '';
    const stdout = typeof err.stdout === 'string' ? err.stdout.trim() : '';
    const detail =
      stderr ||
      stdout ||
      (typeof err.message === 'string' ? err.message : String(error));
    return { ok: false, detail };
  }
}

export async function exportReceiptBundle(options: {
  receiptId: string;
  configPath: string;
  outPath: string;
  redact?: boolean;
  cli?: KnoloCliInvocation;
}): Promise<{ ok: true; outPath: string } | { ok: false; detail: string }> {
  const args = [
    'receipt',
    'export',
    options.receiptId,
    '--config',
    options.configPath,
    '--out',
    options.outPath,
  ];
  if (options.redact !== false) {
    args.push('--redact');
  }
  const run = await runKnoloCli(args, options.cli);
  if (!run.ok) {
    return { ok: false, detail: run.detail };
  }
  return { ok: true, outPath: options.outPath };
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseVerifyReport(stdout: string): ReceiptVerifyReport | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed)) return null;
  if (
    parsed.ok !== true ||
    parsed.version !== 'knolo-receipt-bundle-v1' ||
    parsed.type !== 'openclaw-knolo-query-v1' ||
    typeof parsed.receiptId !== 'string' ||
    typeof parsed.byteSha256 !== 'string' ||
    typeof parsed.stateRoot !== 'string' ||
    typeof parsed.principal !== 'string' ||
    typeof parsed.redactedCaller !== 'boolean' ||
    parsed.integrity !== 'record-and-replay' ||
    typeof parsed.decision !== 'string'
  ) {
    return null;
  }
  return {
    ok: true,
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    receiptId: parsed.receiptId,
    byteSha256: parsed.byteSha256,
    stateRoot: parsed.stateRoot,
    principal: parsed.principal,
    redactedCaller: parsed.redactedCaller,
    integrity: 'record-and-replay',
    decision: parsed.decision,
  };
}

function parseCitation(stdout: string): VerifiedAnswerCitation | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed)) return null;
  if (
    parsed.version !== 'knolo-verified-answer-v1' ||
    typeof parsed.bundleSha256 !== 'string' ||
    !isPlainRecord(parsed.pack) ||
    typeof parsed.pack.byteSha256 !== 'string' ||
    typeof parsed.pack.stateRoot !== 'string'
  ) {
    return null;
  }
  const reference =
    typeof parsed.pack.reference === 'string'
      ? parsed.pack.reference
      : undefined;
  return {
    version: 'knolo-verified-answer-v1',
    bundleSha256: parsed.bundleSha256,
    pack: {
      byteSha256: parsed.pack.byteSha256,
      stateRoot: parsed.pack.stateRoot,
      ...(reference === undefined ? {} : { reference }),
    },
  };
}

function abstain(
  reason: AbstainReason,
  detail: string,
  verifyReport?: ReceiptVerifyReport
): GateAbstainResult {
  return {
    status: 'abstain',
    reason,
    detail,
    ...(verifyReport === undefined ? {} : { verifyReport }),
    disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
  };
}

export async function verifyReceiptBundleAndCite(
  input: VerifyReceiptGateInput
): Promise<ReceiptGateResult> {
  const requireRedactedCaller = input.requireRedactedCaller ?? true;
  const cli = input.cli ?? defaultKnoloCli();

  if (!input.bundlePath || !existsSync(input.bundlePath)) {
    return abstain(
      'RECEIPT_MISSING',
      `Receipt bundle file is missing: ${input.bundlePath || '(empty path)'}`
    );
  }

  let rawBundleBytes: Buffer;
  let parsedBundle: unknown;
  try {
    rawBundleBytes = await readFile(input.bundlePath);
    parsedBundle = JSON.parse(stripUtf8Bom(rawBundleBytes.toString('utf8')));
  } catch (error) {
    return abstain(
      'RECEIPT_VERIFY_FAILED',
      `Receipt bundle could not be parsed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  if (!isPlainRecord(parsedBundle) || !isPlainRecord(parsedBundle.receipt)) {
    return abstain(
      'RECEIPT_VERIFY_FAILED',
      'Receipt bundle must be a JSON object containing a receipt record.'
    );
  }

  const verifyRun = await runKnoloCli(
    ['receipt', 'verify', input.bundlePath, '--pack', input.packPath],
    cli
  );
  if (!verifyRun.ok) {
    return abstain(
      'RECEIPT_VERIFY_FAILED',
      `knolo receipt verify failed: ${verifyRun.detail}`
    );
  }

  const verifyReport = parseVerifyReport(verifyRun.stdout);
  if (!verifyReport) {
    return abstain(
      'RECEIPT_VERIFY_FAILED',
      'knolo receipt verify returned an unexpected payload.'
    );
  }

  if (verifyReport.decision !== 'allow') {
    return abstain(
      'POLICY_DENIED',
      `Verified receipt decision was ${verifyReport.decision}, expected allow.`,
      verifyReport
    );
  }

  const citeRun = await runKnoloCli(
    ['receipt', 'cite', input.bundlePath, '--pack', input.packPath],
    cli
  );
  if (!citeRun.ok) {
    return abstain(
      'RECEIPT_CITE_FAILED',
      `knolo receipt cite failed: ${citeRun.detail}`,
      verifyReport
    );
  }

  const citation = parseCitation(citeRun.stdout);
  if (!citation) {
    return abstain(
      'RECEIPT_CITE_FAILED',
      'knolo receipt cite returned an invalid knolo-verified-answer-v1 payload.',
      verifyReport
    );
  }

  const computedBundleSha256 = `sha256-${sha256Hex(rawBundleBytes)}`;
  if (citation.bundleSha256 !== computedBundleSha256) {
    return abstain(
      'RECEIPT_CITE_FAILED',
      `Citation bundleSha256 (${citation.bundleSha256}) does not match raw bundle digest (${computedBundleSha256}).`,
      verifyReport
    );
  }

  if (
    citation.pack.byteSha256 !== verifyReport.byteSha256 ||
    citation.pack.stateRoot !== verifyReport.stateRoot
  ) {
    return abstain(
      'RECEIPT_CITE_FAILED',
      'Citation pack pin disagrees with verified receipt report.',
      verifyReport
    );
  }

  if (requireRedactedCaller) {
    const receiptRecord = parsedBundle.receipt;
    const redactedMeta = parsedBundle.redacted;
    const isRedacted =
      verifyReport.redactedCaller === true &&
      isPlainRecord(redactedMeta) &&
      redactedMeta.caller === true &&
      !('caller' in receiptRecord);
    if (!isRedacted) {
      return abstain(
        'CALLER_NOT_REDACTED',
        'Receipt bundle did not redact caller metadata; refusing to emit shareable citation.',
        verifyReport
      );
    }
  }

  if (input.expectedPack) {
    if (
      verifyReport.byteSha256 !== input.expectedPack.sha256 ||
      verifyReport.stateRoot !== input.expectedPack.stateRoot
    ) {
      return abstain(
        'PACK_MISMATCH',
        `Receipt pack pin (${verifyReport.byteSha256} / ${verifyReport.stateRoot}) does not match expected mount pin (${input.expectedPack.sha256} / ${input.expectedPack.stateRoot}).`,
        verifyReport
      );
    }
  }

  const receiptRecord = parsedBundle.receipt;
  const recordedQuery =
    typeof receiptRecord.query === 'string' ? receiptRecord.query : '';
  if (
    input.expectedQuery !== undefined &&
    recordedQuery !== input.expectedQuery
  ) {
    return abstain(
      'QUERY_MISMATCH',
      `Receipt query (${JSON.stringify(recordedQuery)}) does not match requested question (${JSON.stringify(input.expectedQuery)}).`,
      verifyReport
    );
  }

  const returned = Array.isArray(receiptRecord.returned)
    ? receiptRecord.returned
    : [];
  const hitCount =
    typeof receiptRecord.hitCount === 'number'
      ? receiptRecord.hitCount
      : returned.length;
  if (hitCount < 1 || returned.length < 1) {
    return abstain(
      'NO_VERIFIED_EVIDENCE',
      'Verified receipt recorded zero returned hits; host abstains from citing an answer.',
      verifyReport
    );
  }

  if (input.expectedHit) {
    const matched = returned.some(
      (entry) =>
        isPlainRecord(entry) &&
        entry.objectId === input.expectedHit?.objectId &&
        entry.start === input.expectedHit?.start &&
        entry.end === input.expectedHit?.end
    );
    if (!matched) {
      return abstain(
        'EVIDENCE_NOT_IN_RECEIPT',
        `Claimed hit (${input.expectedHit.objectId}:${input.expectedHit.start}-${input.expectedHit.end}) is not listed in the verified receipt's returned spans.`,
        verifyReport
      );
    }
  }

  if (
    input.expectedExcerpt !== undefined &&
    input.readbackExcerpt !== undefined &&
    input.expectedExcerpt !== input.readbackExcerpt
  ) {
    return abstain(
      'EVIDENCE_NOT_IN_RECEIPT',
      'Claimed excerpt does not match exact knolo_get readback at the verified stateRoot.',
      verifyReport
    );
  }

  return {
    status: 'verified',
    receiptId: verifyReport.receiptId,
    bundleSha256: citation.bundleSha256,
    verifyReport,
    citation,
    disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
  };
}
