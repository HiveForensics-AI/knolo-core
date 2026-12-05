import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
  if (!input.out) {
    throw new BoxError('BOX_EXPORT', '--out needs a directory.');
  }
  if (!input.license?.trim()) {
    throw new BoxError(
      'BOX_EXPORT',
      '--license needs an SPDX id, for example Apache-2.0.'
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
    const pin = pins.scopes[scope];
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
        detail: 'file sha256 does not match pins.json',
      });
    }
    if (report.stateRoot !== pin.stateRoot) {
      findings.push({
        code: 'pin',
        scope,
        detail: 'stateRoot does not match pins.json',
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
  const report: BoxExportReport = {
    ok: !blocking && copies.length === selected.length,
    license: input.license.trim(),
    overrides: [...overrides],
    confirmations,
    images,
    findings,
  };
  if (!report.ok) return report;

  await mkdir(out, { recursive: true, mode: 0o700 });
  for (const copy of copies) {
    await writeFile(copy.destination, copy.bytes, { mode: 0o600 });
  }
  await writeFile(
    path.join(out, 'export-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    { mode: 0o600 }
  );
  return report;
}

export function exportNextSteps(
  report: BoxExportReport,
  input: { allowPrivate?: boolean; allowFindings?: boolean }
): string[] {
  if (report.ok) return [];
  const steps = new Set<string>();
  for (const finding of report.findings) {
    if (finding.code === 'license') {
      steps.add(
        'Check that --license names the license recorded for the image.'
      );
    } else if (finding.code === 'pin') {
      steps.add(
        'Run knolo-box build again so pins.json matches the images on disk.'
      );
    } else if (finding.code === 'private-scope') {
      if (input.allowPrivate !== true) {
        steps.add(
          'Pass --allow-private to record the override, or leave the private scope out of the export.'
        );
      }
    } else if (input.allowFindings !== true) {
      steps.add(
        'Pass --allow-findings to record the findings, or fix them in the sources and rebuild.'
      );
    }
  }
  if (steps.size === 0) {
    steps.add('See the findings in the export report above.');
  }
  return [...steps];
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
      : SHAREABLE_SCOPES.filter((name) => pins.scopes[name]);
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
    parsed = JSON.parse(await readFile(path.join(output, 'pins.json'), 'utf8'));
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
    typeof record.scopes !== 'object'
  ) {
    throw new BoxError('BOX_EXPORT', 'pins.json is not a box pin file.');
  }
  return parsed as BoxPins;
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
