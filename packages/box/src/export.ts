import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  checkKnowledgePublishV5,
  type KnowledgePublishFindingV5,
} from '@knolo/core';
import { SCOPE_NAMES, type BoxConfig, type BoxScopeName } from './config.js';
import { BoxError } from './errors.js';
import type { BoxPins } from './build.js';

const SHAREABLE_SCOPES: BoxScopeName[] = ['skills', 'files'];

export type BoxExportFinding =
  | KnowledgePublishFindingV5
  | {
      code: 'pin';
      scope: BoxScopeName;
      detail: string;
    };

export type BoxExportImage = {
  scope: BoxScopeName;
  sha256: string;
  stateRoot: string;
  bytes: number;
  chunks: number;
  path?: string;
};

export type BoxExportReport = {
  ok: boolean;
  license: string | null;
  overrides: string[];
  confirmations: string[];
  images: BoxExportImage[];
  findings: BoxExportFinding[];
};

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

export async function exportBox(input: {
  config: BoxConfig;
  out: string | undefined;
  license: string | undefined;
  scopes: readonly string[];
  allowPrivate?: boolean;
  allowFindings?: boolean;
}): Promise<BoxExportReport> {
  if (!isPlainObjectRecord(input)) {
    throw new BoxError(
      'BOX_EXPORT',
      'Box export input must be a plain object.'
    );
  }
  if (
    typeof input.out !== 'string' ||
    !input.out.trim() ||
    input.out.includes('\0')
  ) {
    throw new BoxError(
      'BOX_EXPORT',
      'Missing --out directory. Pass --out <dir> to choose an export directory. Nothing was written.'
    );
  }
  if (!input.license?.trim()) {
    throw new BoxError(
      'BOX_EXPORT',
      'Missing --license SPDX identifier (for example --license Apache-2.0 or --license MIT). Pass --license <SPDX> and rerun knolo-box export. Nothing was written.'
    );
  }
  const pins = await readPins(input.config.output);
  const selected = selectScopes(input.scopes, pins);
  const out = path.resolve(input.out);
  const findings: BoxExportFinding[] = [];
  const images: BoxExportImage[] = [];
  const overrides = new Set<string>();
  const confirmations: string[] = [];
  const copies: Array<{ destination: string; bytes: Uint8Array }> = [];

  for (const scope of selected) {
    const pin = readScopePin(pins, scope);
    if (!pin) {
      throw new BoxError('BOX_EXPORT', `Scope ${scope} is not pinned.`);
    }
    const imagePath = path.join(input.config.output, `${scope}.v5`);
    const bytes = await readScopeImage(imagePath, scope);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    let report;
    try {
      report = checkKnowledgePublishV5(bytes, {
        license: input.license,
        allowPrivate: input.allowPrivate,
        allowFindings: input.allowFindings,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'invalid image';
      throw new BoxError('BOX_EXPORT', message);
    }
    const pinMatches =
      sha256 === pin.sha256 && report.stateRoot === pin.stateRoot;
    if (sha256 !== pin.sha256) {
      findings.push({
        code: 'pin',
        scope,
        detail: `file sha256 does not match pins.json (pinned ${pin.sha256}, actual ${sha256}); run knolo-box verify or knolo-box build to refresh pins.json`,
      });
    }
    if (report.stateRoot !== pin.stateRoot) {
      findings.push({
        code: 'pin',
        scope,
        detail: `stateRoot does not match pins.json (pinned ${pin.stateRoot}, actual ${report.stateRoot}); run knolo-box verify or knolo-box build to refresh pins.json`,
      });
    }
    for (const override of report.overrides) overrides.add(override);
    for (const line of report.confirmations) {
      if (!confirmations.includes(line)) confirmations.push(line);
    }
    findings.push(...report.findings);
    const destination = path.join(out, `${scope}.v5`);
    const accepted = pinMatches && report.ok;
    images.push({
      scope,
      sha256: report.sha256,
      stateRoot: report.stateRoot,
      bytes: report.bytes,
      chunks: report.chunks,
      ...(accepted ? { path: destination } : {}),
    });
    if (accepted) copies.push({ destination, bytes });
  }

  const blocking = findings.some((finding) => {
    if (finding.code === 'license' || finding.code === 'pin') return true;
    if (finding.code === 'private-scope') return input.allowPrivate !== true;
    return input.allowFindings !== true;
  });
  const ok = !blocking && copies.length === selected.length;
  const report: BoxExportReport = {
    ok,
    license: input.license.trim(),
    overrides: [...overrides],
    confirmations,
    images: ok ? images : images.map(({ path: _omitted, ...image }) => image),
    findings,
  };
  if (!report.ok) return report;

  const destinations = [
    ...copies.map((copy) => copy.destination),
    path.join(out, 'export-report.json'),
  ];
  // Refuse an --out that is not an existing directory (or absent) before any
  // write, so a symlinked/regular-file --out can never redirect the export.
  await checkExportDirectory(out);
  // Every destination is checked before the first byte is written: a rejected
  // target leaves the export directory exactly as it was.
  for (const destination of destinations) {
    await checkExportDestination(destination);
  }

  const artifacts: Array<{ destination: string; bytes: Uint8Array }> = [
    ...copies,
    {
      destination: path.join(out, 'export-report.json'),
      bytes: new TextEncoder().encode(`${JSON.stringify(report, null, 2)}\n`),
    },
  ];
  // The report is published last, after every accepted image landed.
  const temps: string[] = [];
  try {
    for (const artifact of artifacts) {
      const temp = await writeExportTemp(out, artifact.bytes);
      temps.push(temp);
      await rename(temp, artifact.destination);
      temps.pop();
    }
  } finally {
    await Promise.all(temps.map((temp) => rm(temp, { force: true })));
  }
  return report;
}

/**
 * Refuse an `--out` that already exists as anything other than a real
 * directory. Only `out` itself is inspected: OS-level symlinks in ancestor
 * paths (for example /var -> /private/var on macOS) stay accepted.
 */
async function checkExportDirectory(out: string): Promise<void> {
  let info;
  try {
    info = await lstat(out);
  } catch (error) {
    if (isEnoent(error)) {
      await mkdir(out, { recursive: true, mode: 0o700 });
      return;
    }
    throw error;
  }
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new BoxError(
      'BOX_EXPORT',
      `--out ${out} must be a directory or absent. It is a ${
        info.isSymbolicLink() ? 'symlink' : 'non-directory entry'
      }. No export image or report was written.`
    );
  }
}

/**
 * Refuse any pre-existing destination that is not a regular file. `lstat`
 * never follows the final component, so a symlink (including a dangling one)
 * is caught here instead of being written through. FIFOs, sockets, devices,
 * and directories are refused for the same reason.
 */
async function checkExportDestination(destination: string): Promise<void> {
  let info;
  try {
    info = await lstat(destination);
  } catch (error) {
    if (isEnoent(error)) return;
    throw error;
  }
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new BoxError(
      'BOX_EXPORT',
      `Export destination ${path.basename(destination)} must be a regular file or absent. It is a ${
        info.isSymbolicLink() ? 'symlink' : 'non-regular entry'
      }. No export image or report was written.`
    );
  }
}

/**
 * Write one artifact to a unique sibling temp file created exclusively
 * (`wx`, mode 0600) so a racing writer cannot share it, and return its path
 * for the caller to rename into place.
 *
 * Windows note: `rename` over an existing file fails with EPERM/EACCES when
 * the destination is open elsewhere, and unlike POSIX it will not replace a
 * destination that appeared as a symlink between the check and the rename; on
 * POSIX the rename replaces the link itself and never writes through it. Both
 * outcomes leave the export refusing to follow a link.
 */
async function writeExportTemp(
  out: string,
  bytes: Uint8Array
): Promise<string> {
  const temp = path.join(
    out,
    `.${randomBytes(6).toString('hex')}.knolo-export.tmp`
  );
  const handle = await open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
  } catch (error) {
    await handle.close().catch(() => undefined);
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
  await handle.close();
  return temp;
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  );
}

function selectScopes(
  requested: readonly string[],
  pins: BoxPins
): BoxScopeName[] {
  const names =
    requested.length > 0
      ? requested.map((name) => {
          if (!isScopeName(name)) {
            throw new BoxError('BOX_EXPORT', `Unknown scope ${name}.`);
          }
          return name;
        })
      : SHAREABLE_SCOPES.filter(
          (name) =>
            Object.prototype.hasOwnProperty.call(pins.scopes, name) &&
            pins.scopes[name] !== undefined
        );
  if (names.length === 0) {
    throw new BoxError(
      'BOX_EXPORT',
      'No skills or files image is pinned. Pass --scope to name one.'
    );
  }
  return [...new Set(names)];
}

function isScopeName(value: string): value is BoxScopeName {
  return (SCOPE_NAMES as readonly string[]).includes(value);
}

async function readPins(output: string): Promise<BoxPins> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      (await readFile(path.join(output, 'pins.json'), 'utf8')).replace(
        /^\uFEFF/,
        ''
      )
    );
  } catch {
    throw new BoxError(
      'BOX_EXPORT',
      'pins.json is missing. Run knolo-box build.'
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BoxError('BOX_EXPORT', 'pins.json must be a JSON object.');
  }
  const record = parsed as { version?: unknown; scopes?: unknown };
  if (
    record.version !== 1 ||
    !record.scopes ||
    typeof record.scopes !== 'object' ||
    Array.isArray(record.scopes)
  ) {
    throw new BoxError('BOX_EXPORT', 'pins.json is not a box pin file.');
  }
  return parsed as BoxPins;
}

function readScopePin(
  pins: BoxPins,
  scope: BoxScopeName
): { sha256: string; stateRoot: string } | undefined {
  if (!Object.prototype.hasOwnProperty.call(pins.scopes, scope)) {
    return undefined;
  }
  const raw = pins.scopes[scope] as unknown;
  if (raw === undefined) return undefined;
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    typeof (raw as { sha256?: unknown }).sha256 !== 'string' ||
    !(raw as { sha256: string }).sha256.trim() ||
    typeof (raw as { stateRoot?: unknown }).stateRoot !== 'string' ||
    !(raw as { stateRoot: string }).stateRoot.trim()
  ) {
    throw new BoxError(
      'BOX_EXPORT',
      `pins.json entry for scope ${scope} is malformed. Run knolo-box build.`
    );
  }
  return raw as { sha256: string; stateRoot: string };
}

async function readScopeImage(
  imagePath: string,
  scope: BoxScopeName
): Promise<Uint8Array> {
  try {
    return new Uint8Array(await readFile(imagePath));
  } catch {
    throw new BoxError(
      'BOX_EXPORT',
      `Missing ${scope}.v5 for the pinned scope.`
    );
  }
}
