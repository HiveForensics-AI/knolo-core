import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify, types } from 'node:util';
import { parseJsonStringArrayEnv, resolvePublishedNpxCommand } from './host.js';

const execFileAsync = promisify(execFile);
const utf8SpanDecoder = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});

export const PUBLISHED_CLI_PACKAGE = '@knolo/cli@6.2.14';
export const RECEIPT_INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check. It does not mean a claim is proven.';

export type AbstainReason =
  | 'AUDIT_UNAVAILABLE'
  | 'POLICY_DENIED'
  | 'MOUNT_UNVERIFIED'
  | 'QUERY_INVALID'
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

export type PackSpanReader = (
  packPath: string,
  expectedStateRoot: string,
  span: HitSpan
) => Promise<string | null>;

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
  readPackSpan?: PackSpanReader;
}

interface CoreV5ReaderModule {
  openKnowledgeImageV5: (bytes: Uint8Array) => {
    stateRoot: string;
    getObject: (id: string) => { id: string; bytes: Uint8Array } | undefined;
  };
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

let coreV5ReaderPromise: Promise<CoreV5ReaderModule | null> | undefined;

async function loadCoreV5Reader(): Promise<CoreV5ReaderModule | null> {
  if (coreV5ReaderPromise !== undefined) return coreV5ReaderPromise;
  coreV5ReaderPromise = (async () => {
    const localCore = path.join(repoRoot, 'packages/core/dist/index.js');
    if (!existsSync(localCore)) return null;
    try {
      const mod = (await import(
        pathToFileURL(localCore).href
      )) as Partial<CoreV5ReaderModule>;
      if (typeof mod.openKnowledgeImageV5 !== 'function') return null;
      return mod as CoreV5ReaderModule;
    } catch {
      return null;
    }
  })();
  return coreV5ReaderPromise;
}

/**
 * Canonicalizes query text using the exact same NFKC + whitespace-collapse rule
 * that `@knolo/tools` applies before writing `receipt.query`.
 */
export function normalizeKnoloQuery(query: string): string {
  return query.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export function defaultKnoloCli(): KnoloCliInvocation {
  const envCommand = process.env.KNOLO_CLI_COMMAND?.trim();
  if (envCommand) {
    return {
      command: envCommand,
      argsPrefix: parseJsonStringArrayEnv(
        process.env.KNOLO_CLI_ARGS,
        'KNOLO_CLI_ARGS'
      ),
    };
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

  return resolvePublishedNpxCommand(PUBLISHED_CLI_PACKAGE);
}

function quoteCmdExeToken(token: string): string {
  if (/[\r\n\0"]/.test(token)) {
    throw new Error(
      'Windows .cmd argument contains unsupported control or quote characters.'
    );
  }
  const escaped = token.replace(/%/g, '%%');
  if (escaped.length === 0 || /[\s&|<>()^;,]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
}

export async function runKnoloCli(
  args: string[],
  cli: KnoloCliInvocation = defaultKnoloCli()
): Promise<{ ok: true; stdout: string } | { ok: false; detail: string }> {
  try {
    const fullArgs = [...cli.argsPrefix, ...args];
    const isWinBatch =
      process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli.command);
    if (isWinBatch) {
      const cmdLine = [cli.command, ...fullArgs]
        .map((token) => quoteCmdExeToken(token))
        .join(' ');
      const { stdout } = await execFileAsync(
        process.env.ComSpec || 'cmd.exe',
        ['/d', '/s', '/c', `"${cmdLine}"`],
        {
          encoding: 'utf8',
          maxBuffer: 10 * 1024 * 1024,
          windowsHide: true,
          windowsVerbatimArguments: true,
        }
      );
      return { ok: true, stdout: stdout.trim() };
    }
    const { stdout } = await execFileAsync(cli.command, fullArgs, {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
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

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
}

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isExoticBuiltIn(value: object): boolean {
  try {
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
    ) {
      return true;
    }
    if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
      return true;
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  return false;
}

function readHitSpan(value: unknown): HitSpan | null {
  if (!isPlainRecord(value)) return null;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    if (isExoticBuiltIn(value)) return null;
    if (
      !Object.prototype.hasOwnProperty.call(value, 'objectId') ||
      !Object.prototype.hasOwnProperty.call(value, 'start') ||
      !Object.prototype.hasOwnProperty.call(value, 'end')
    ) {
      return null;
    }
    const objectId = value.objectId;
    const start = value.start;
    const end = value.end;
    if (
      typeof objectId !== 'string' ||
      objectId.length === 0 ||
      typeof start !== 'number' ||
      !Number.isSafeInteger(start) ||
      Object.is(start, -0) ||
      typeof end !== 'number' ||
      !Number.isSafeInteger(end) ||
      Object.is(end, -0) ||
      start < 0 ||
      end <= start
    ) {
      return null;
    }
    return { objectId, start, end };
  } catch {
    return null;
  }
}

async function readVerifiedSpanFromPack(
  packPath: string,
  expectedStateRoot: string,
  spans: HitSpan[]
): Promise<
  | { available: false }
  | { available: true; texts: string[] }
  | { available: true; error: string }
> {
  const core = await loadCoreV5Reader();
  if (!core) return { available: false };
  try {
    const packBytes = await readFile(packPath);
    const image = core.openKnowledgeImageV5(packBytes);
    if (image.stateRoot !== expectedStateRoot) {
      return {
        available: true,
        error: `Opened pack stateRoot (${image.stateRoot}) disagrees with verified stateRoot (${expectedStateRoot}).`,
      };
    }
    const texts: string[] = [];
    for (const span of spans) {
      const object = image.getObject(span.objectId);
      if (!object) continue;
      if (
        span.start < 0 ||
        span.end <= span.start ||
        span.end > object.bytes.length
      ) {
        continue;
      }
      texts.push(
        utf8SpanDecoder.decode(object.bytes.slice(span.start, span.end))
      );
    }
    return { available: true, texts };
  } catch (error) {
    return {
      available: true,
      error: `Failed to read verified span from pack: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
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

  if (!input.bundlePath) {
    return abstain('RECEIPT_MISSING', 'Receipt bundle path is empty.');
  }
  try {
    const bundleStat = await stat(input.bundlePath);
    if (!bundleStat.isFile()) {
      return abstain(
        'RECEIPT_VERIFY_FAILED',
        `Receipt bundle path is not a regular file: ${input.bundlePath}`
      );
    }
  } catch (error) {
    const err = error as { code?: unknown };
    if (err.code === 'ENOENT') {
      return abstain(
        'RECEIPT_MISSING',
        `Receipt bundle file is missing: ${input.bundlePath}`
      );
    }
    return abstain(
      'RECEIPT_VERIFY_FAILED',
      `Receipt bundle could not be accessed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  if (!input.packPath) {
    return abstain('RECEIPT_VERIFY_FAILED', 'Pack path is empty.');
  }
  try {
    const packStat = await stat(input.packPath);
    if (!packStat.isFile()) {
      return abstain(
        'RECEIPT_VERIFY_FAILED',
        `Pack path is not a regular file: ${input.packPath}`
      );
    }
  } catch (error) {
    return abstain(
      'RECEIPT_VERIFY_FAILED',
      `Pack file could not be accessed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  let rawBundleBytes: Buffer;
  let parsedBundle: unknown;
  try {
    rawBundleBytes = await readFile(input.bundlePath);
    parsedBundle = JSON.parse(
      stripUtf8Bom(utf8SpanDecoder.decode(rawBundleBytes))
    );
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

  if (input.expectedPack !== undefined) {
    let expectedSha256: unknown;
    let expectedStateRoot: unknown;
    try {
      if (
        isPlainRecord(input.expectedPack) &&
        Object.prototype.hasOwnProperty.call(input.expectedPack, 'sha256') &&
        Object.prototype.hasOwnProperty.call(input.expectedPack, 'stateRoot')
      ) {
        expectedSha256 = input.expectedPack.sha256;
        expectedStateRoot = input.expectedPack.stateRoot;
      }
    } catch {
      expectedSha256 = undefined;
      expectedStateRoot = undefined;
    }
    if (
      typeof expectedSha256 !== 'string' ||
      typeof expectedStateRoot !== 'string' ||
      verifyReport.byteSha256 !== expectedSha256 ||
      verifyReport.stateRoot !== expectedStateRoot
    ) {
      const shaDisplay =
        typeof expectedSha256 === 'string' ? expectedSha256 : '<invalid>';
      const rootDisplay =
        typeof expectedStateRoot === 'string' ? expectedStateRoot : '<invalid>';
      return abstain(
        'PACK_MISMATCH',
        `Receipt pack pin (${verifyReport.byteSha256} / ${verifyReport.stateRoot}) does not match expected mount pin (${shaDisplay} / ${rootDisplay}).`,
        verifyReport
      );
    }
  }

  const receiptRecord = parsedBundle.receipt;
  const recordedQuery =
    typeof receiptRecord.query === 'string' ? receiptRecord.query : '';
  if (input.expectedQuery !== undefined) {
    const normalizedExpected = normalizeKnoloQuery(input.expectedQuery);
    if (!normalizedExpected || recordedQuery !== normalizedExpected) {
      return abstain(
        'QUERY_MISMATCH',
        `Receipt query (${JSON.stringify(recordedQuery)}) does not match requested question (${JSON.stringify(normalizedExpected || input.expectedQuery)}).`,
        verifyReport
      );
    }
  }

  const returnedRaw = isArraySafe(receiptRecord.returned)
    ? receiptRecord.returned
    : [];
  const validReturned: HitSpan[] = [];
  for (const entry of returnedRaw) {
    const span = readHitSpan(entry);
    if (span) validReturned.push(span);
  }
  const hitCount =
    typeof receiptRecord.hitCount === 'number'
      ? receiptRecord.hitCount
      : validReturned.length;
  if (hitCount < 1 || validReturned.length < 1) {
    return abstain(
      'NO_VERIFIED_EVIDENCE',
      'Verified receipt recorded zero returned hits; host abstains from citing an answer.',
      verifyReport
    );
  }

  let expectedHit: HitSpan | undefined;
  if (input.expectedHit !== undefined) {
    const parsedHit = readHitSpan(input.expectedHit);
    if (!parsedHit) {
      return abstain(
        'EVIDENCE_NOT_IN_RECEIPT',
        'Claimed hit span has invalid coordinates (expected start >= 0 and end > start).',
        verifyReport
      );
    }
    expectedHit = parsedHit;
    const matched = validReturned.some(
      (entry) =>
        entry.objectId === parsedHit.objectId &&
        entry.start === parsedHit.start &&
        entry.end === parsedHit.end
    );
    if (!matched) {
      return abstain(
        'EVIDENCE_NOT_IN_RECEIPT',
        `Claimed hit (${parsedHit.objectId}:${parsedHit.start}-${parsedHit.end}) is not listed in the verified receipt's returned spans.`,
        verifyReport
      );
    }
  }

  if (input.expectedExcerpt !== undefined) {
    if (
      input.readbackExcerpt !== undefined &&
      input.expectedExcerpt !== input.readbackExcerpt
    ) {
      return abstain(
        'EVIDENCE_NOT_IN_RECEIPT',
        'Claimed excerpt does not match exact knolo_get readback at the verified stateRoot.',
        verifyReport
      );
    }

    const candidateSpans = expectedHit ? [expectedHit] : validReturned;

    if (input.readPackSpan) {
      let matched = false;
      for (const span of candidateSpans) {
        let text: string | null;
        try {
          text = await input.readPackSpan(
            input.packPath,
            verifyReport.stateRoot,
            span
          );
        } catch (error) {
          return abstain(
            'EVIDENCE_NOT_IN_RECEIPT',
            `Pack span reader failed: ${
              error instanceof Error ? error.message : String(error)
            }`,
            verifyReport
          );
        }
        if (text === input.expectedExcerpt) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        return abstain(
          'EVIDENCE_NOT_IN_RECEIPT',
          'Claimed excerpt does not match the verified span bytes in the pinned .v5 pack.',
          verifyReport
        );
      }
    } else {
      const packRead = await readVerifiedSpanFromPack(
        input.packPath,
        verifyReport.stateRoot,
        candidateSpans
      );
      if (packRead.available) {
        if ('error' in packRead) {
          return abstain(
            'EVIDENCE_NOT_IN_RECEIPT',
            packRead.error,
            verifyReport
          );
        }
        if (!packRead.texts.includes(input.expectedExcerpt)) {
          return abstain(
            'EVIDENCE_NOT_IN_RECEIPT',
            'Claimed excerpt does not match the verified span bytes in the pinned .v5 pack.',
            verifyReport
          );
        }
      } else if (input.readbackExcerpt === undefined) {
        return abstain(
          'EVIDENCE_NOT_IN_RECEIPT',
          'Claimed excerpt cannot be verified without pack byte access or knolo_get readbackExcerpt.',
          verifyReport
        );
      }
    }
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
