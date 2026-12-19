import { createHash } from 'node:crypto';
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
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

  await mkdir(out, { recursive: true, mode: 0o700 });
  const files = [
    ...copies,
    {
      destination: path.join(out, 'export-report.json'),
      bytes: Buffer.from(`${JSON.stringify(report, null, 2)}\n`),
    },
  ];
  for (const file of files) {
    await checkExportDestination(file.destination);
  }

  const staging = await mkdtemp(path.join(out, '.knolo-box-export-'));
  try {
    for (const file of files) {
      await writeFile(
        path.join(staging, path.basename(file.destination)),
        file.bytes,
        {
          mode: 0o600,
          flag: 'wx',
        }
      );
    }
    for (const file of files) {
      await rename(
        path.join(staging, path.basename(file.destination)),
        file.destination
      );
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return report;
}

async function checkExportDestination(destination: string): Promise<void> {
  try {
    if (!(await lstat(destination)).isFile()) {
      throw new BoxError(
        'BOX_EXPORT',
        `Export destination ${path.basename(destination)} must be a regular file or absent. No export image or report was written.`
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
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
