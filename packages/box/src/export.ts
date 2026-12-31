import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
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
const MAX_EXPORT_REPORT_BYTES = 1024 * 1024;
const MAX_EXPORT_IMAGE_BYTES = 512 * 1024 * 1024;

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

export async function exportBox(input: {
  config: BoxConfig;
  out: string | undefined;
  license: string | undefined;
  scopes: readonly string[];
  allowPrivate?: boolean;
  allowFindings?: boolean;
}): Promise<BoxExportReport> {
  if (!input.out?.trim()) {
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

type ExportImageCheck = { scope: BoxScopeName; ok: boolean; reason?: string };

export async function verifyBoxExport(dir: string): Promise<{
  ok: boolean;
  images: ExportImageCheck[];
  reason?: string;
}> {
  const root = path.resolve(dir);
  let report;
  try {
    if (!(await lstat(root)).isDirectory()) {
      throw new BoxError('BOX_EXPORT', '--export requires a real directory.');
    }
    report = await readExportReport(root);
  } catch (error) {
    const reason =
      error instanceof BoxError
        ? error.message
        : 'Cannot read the export directory.';
    return { ok: false, images: [], reason };
  }
  const images: ExportImageCheck[] = [];
  for (const image of report.images) {
    images.push(await verifyExportImage(root, image, report.license));
  }
  const failed = images.filter((image) => !image.ok);
  if (!failed.length) return { ok: true, images };
  const reason = failed
    .map((image) => `${image.scope}.v5: ${image.reason}`)
    .join(' ');
  return { ok: false, images, reason };
}

async function verifyExportImage(
  root: string,
  image: BoxExportImage,
  license: string
): Promise<ExportImageCheck> {
  const { scope } = image;
  let checked;
  try {
    // The saved path belongs to the publisher, even when it still exists.
    const bytes = await readExportArtifact(
      root,
      `${scope}.v5`,
      MAX_EXPORT_IMAGE_BYTES
    );
    checked = checkKnowledgePublishV5(bytes, { license });
  } catch (error) {
    const reason =
      error instanceof BoxError ? error.message : 'Invalid V5 image.';
    return { scope, ok: false, reason };
  }
  if (!checked.ok) {
    const codes = [...new Set(checked.findings.map((finding) => finding.code))];
    return {
      scope,
      ok: false,
      reason: `V5 publish check failed (${codes.join(', ')}).`,
    };
  }
  const fields = ['sha256', 'stateRoot', 'bytes', 'chunks'] as const;
  const mismatches: string[] = fields.filter(
    (key) => checked[key] !== image[key]
  );
  if (checked.scopes.length !== 1 || checked.scopes[0] !== scope)
    mismatches.push('scope');
  if (!mismatches.length) return { scope, ok: true };
  return {
    scope,
    ok: false,
    reason: `Mismatch with export-report.json: ${mismatches.join(', ')}.`,
  };
}

async function readExportReport(root: string) {
  const bytes = await readExportArtifact(
    root,
    'export-report.json',
    MAX_EXPORT_REPORT_BYTES
  );
  let report: BoxExportReport;
  try {
    report = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    );
  } catch {
    throw new BoxError(
      'BOX_EXPORT',
      'export-report.json must be valid UTF-8 JSON.'
    );
  }
  if (
    report?.ok !== true ||
    typeof report.license !== 'string' ||
    !report.license.trim() ||
    ![report.overrides, report.confirmations, report.findings].every(
      (list) => Array.isArray(list) && list.length === 0
    ) ||
    !Array.isArray(report.images) ||
    !report.images.length ||
    report.images.length > SHAREABLE_SCOPES.length
  ) {
    throw new BoxError(
      'BOX_EXPORT',
      'Expected a successful public export-report.json without overrides or findings.'
    );
  }
  const seen = new Set<BoxScopeName>();
  for (const image of report.images) {
    if (!SHAREABLE_SCOPES.includes(image?.scope) || seen.has(image.scope)) {
      throw new BoxError(
        'BOX_EXPORT',
        'export-report.json must list unique public scopes (skills or files).'
      );
    }
    seen.add(image.scope);
  }
  return { license: report.license, images: report.images };
}

async function readExportArtifact(root: string, name: string, limit: number) {
  const file = path.join(root, name);
  try {
    const entry = await lstat(file, { bigint: true });
    if (!entry.isFile())
      throw new BoxError('BOX_EXPORT', `${name} must be a regular file.`);
    const handle = await open(
      file,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0)
    );
    try {
      const info = await handle.stat({ bigint: true });
      if (!info.isFile() || info.dev !== entry.dev || info.ino !== entry.ino) {
        throw new BoxError('BOX_EXPORT', `${name} changed while opening.`);
      }
      if (info.size > limit)
        throw new BoxError('BOX_EXPORT', `${name} exceeds ${limit} bytes.`);
      // Read at most one byte past the observed size, even if the file grows.
      const size = Number(info.size);
      const bytes = Buffer.alloc(size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(
          bytes,
          offset,
          bytes.length - offset,
          null
        );
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== size)
        throw new BoxError('BOX_EXPORT', `${name} changed while reading.`);
      return bytes.subarray(0, size);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof BoxError) throw error;
    throw new BoxError('BOX_EXPORT', `Missing or unreadable ${name}.`);
  }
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
