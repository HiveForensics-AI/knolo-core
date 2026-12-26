import { createHash, randomBytes } from 'node:crypto';
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  checkKnowledgePublishV5,
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  type KnowledgePublishFindingV5,
} from '@knolo/core';
import { SCOPE_NAMES, type BoxConfig, type BoxScopeName } from './config.js';
import { BoxError } from './errors.js';
import { boxPolicy, type BoxPins } from './build.js';

const SHAREABLE_SCOPES: BoxScopeName[] = ['skills', 'files'];
const WINDOWS_RENAME_RETRY_MS = [10, 20, 40, 80, 160, 320];
type ExportArtifact = { destination: string; bytes: Uint8Array };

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
  /** Portable image paths resolve beside the exported reader policy. */
  path?: string;
};

export type BoxExportReport = {
  ok: boolean;
  license: string | null;
  overrides: string[];
  confirmations: string[];
  images: BoxExportImage[];
  policy?: { path: string; policyRoot: string };
  findings: BoxExportFinding[];
};

export async function exportBox(input: {
  config: BoxConfig;
  out: string | undefined;
  license: string | undefined;
  scopes: readonly string[];
  /** Export public scopes with a matching Box reader policy into a new directory. */
  portable?: boolean;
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
  const { portable, allowPrivate, allowFindings } = input;
  if (portable !== undefined && typeof portable !== 'boolean') {
    throw new BoxError('BOX_EXPORT', 'portable must be a boolean.');
  }
  const pins = await readPins(input.config.output);
  const selected = selectScopes(input.scopes, pins);
  if (
    portable &&
    (allowPrivate ||
      allowFindings ||
      selected.some((scope) => !SHAREABLE_SCOPES.includes(scope)))
  ) {
    throw new BoxError(
      'BOX_EXPORT',
      '--portable accepts only skills and files without --allow-private or --allow-findings. Nothing was written.'
    );
  }
  // Never copy a local sidecar. Only the standard reader policy can travel.
  const policy = portable ? boxPolicy() : undefined;
  const policyRoot = policy && knowledgePolicyRootV5(policy);
  const out = path.resolve(input.out);
  const findings: BoxExportFinding[] = [];
  const images: BoxExportImage[] = [];
  const overrides = new Set<string>();
  const confirmations: string[] = [];
  const copies: ExportArtifact[] = [];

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
        allowPrivate,
        allowFindings,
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
    // A rejected chunk can carry an absolute source path or an arbitrary
    // scope. Portable diagnostics name the selected image instead.
    if (portable) {
      for (const { code, detail } of report.findings) {
        findings.push({ code, detail, scope });
      }
    } else {
      findings.push(...report.findings);
    }
    const destination = path.join(out, `${scope}.v5`);
    let accepted = pinMatches && report.ok;
    if (accepted && policyRoot) {
      const image = mountKnowledgeImageV5(bytes);
      if (image.commit.policyRoot !== policyRoot) {
        findings.push({
          code: 'pin',
          scope,
          detail:
            'image policyRoot does not match the standard Box reader policy required by --portable',
        });
        accepted = false;
      } else if (
        !image.objects.length ||
        image.objects.some(
          (object) => object.kind !== 'chunk' || object.meta.scope !== scope
        )
      ) {
        findings.push({
          code: 'pin',
          scope,
          detail: `--portable requires an image containing only ${scope} chunks`,
        });
        accepted = false;
      }
    }
    images.push({
      scope,
      sha256: report.sha256,
      stateRoot: report.stateRoot,
      bytes: report.bytes,
      chunks: report.chunks,
      ...(accepted
        ? { path: portable ? path.basename(destination) : destination }
        : {}),
    });
    if (accepted) copies.push({ destination, bytes });
  }

  const blocking = findings.some((finding) => {
    if (finding.code === 'license' || finding.code === 'pin') return true;
    if (finding.code === 'private-scope') return allowPrivate !== true;
    return allowFindings !== true;
  });
  const ok = !blocking && copies.length === selected.length;
  const report: BoxExportReport = {
    ok,
    license: input.license.trim(),
    overrides: [...overrides],
    confirmations,
    images: ok ? images : images.map(({ path: _omitted, ...image }) => image),
    ...(ok && policyRoot
      ? { policy: { path: 'policy.json', policyRoot } }
      : {}),
    findings,
  };
  if (!report.ok) return report;

  if (policy && report.policy) {
    copies.push({
      destination: path.join(out, report.policy.path),
      bytes: new TextEncoder().encode(`${JSON.stringify(policy, null, 2)}\n`),
    });
  }
  copies.push({
    destination: path.join(out, 'export-report.json'),
    bytes: new TextEncoder().encode(`${JSON.stringify(report, null, 2)}\n`),
  });
  if (portable) {
    await publishPortable(out, copies);
    return report;
  }
  // Refuse an --out that is not an existing directory (or absent) before any
  // write, so a symlinked/regular-file --out can never redirect the export.
  await checkExportDirectory(out);
  // Every destination is checked before the first byte is written: a rejected
  // target leaves the export directory exactly as it was.
  for (const { destination } of copies) {
    await checkExportDestination(destination);
  }

  // The report is published last, after every accepted image landed.
  const temps: string[] = [];
  try {
    for (const artifact of copies) {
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

async function checkPortableDirectory(out: string): Promise<void> {
  try {
    await lstat(out);
  } catch (error) {
    if (isEnoent(error)) return;
    throw error;
  }
  throw new BoxError(
    'BOX_EXPORT',
    '--portable needs a new directory. Choose an unused --out path. Nothing was written.'
  );
}

// A reusable output directory might contain a stale private image. Publish a
// complete, fresh directory in one rename so no partial pack is ready to copy.
async function publishPortable(
  out: string,
  artifacts: readonly ExportArtifact[]
): Promise<void> {
  await checkPortableDirectory(out);
  const parent = path.dirname(out);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const stage = await mkdtemp(path.join(parent, '.knolo-portable-'));
  try {
    for (const { destination, bytes } of artifacts) {
      await writeFile(path.join(stage, path.basename(destination)), bytes, {
        flag: 'wx',
        mode: 0o600,
      });
    }
    // A Windows scanner can briefly hold a handle on a newly written file.
    // Follow core's bounded backoff, checking for another exporter on retry.
    for (let attempt = 0; ; attempt++) {
      await checkPortableDirectory(out);
      try {
        await rename(stage, out);
        return;
      } catch (error) {
        const ms = WINDOWS_RENAME_RETRY_MS[attempt];
        const code = (error as NodeJS.ErrnoException).code;
        if (
          process.platform !== 'win32' ||
          ms === undefined ||
          !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')
        )
          throw error;
        await delay(ms);
      }
    }
  } catch (error) {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 });
    throw error;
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
