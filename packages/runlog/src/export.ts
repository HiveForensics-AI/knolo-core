import { createHash } from 'node:crypto';
import {
  access,
  copyFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises';
import * as path from 'node:path';

import { canonicalJson } from './encode.js';
import {
  RUNLOG_CHECKPOINTS_FILE,
  RUNLOG_FILE,
  RUNLOG_REDACTIONS_FILE,
  RUNLOG_SECRETS_FILE,
  type RunLogEntryV1,
} from './types.js';
import { verifyRunLog, type VerifyRunLogOptionsV1 } from './verify.js';

export const RUNLOG_EXPORT_MANIFEST_VERSION = 'knolo-runlog-export-manifest-v1';

export type RunExportManifestV1 = {
  version: typeof RUNLOG_EXPORT_MANIFEST_VERSION;
  runId: string;
  runRoot: string;
  files: Array<{ file: string; sha256: string }>;
};

export async function exportRunLog(
  log: string,
  opts: {
    out: string;
    packs?: VerifyRunLogOptionsV1['packs'];
    receipts?: VerifyRunLogOptionsV1['receipts'];
    lockfile?: string;
    homeDir?: string;
    derived?: 'otel' | 'in-toto';
  }
): Promise<RunExportManifestV1> {
  const source = await resolveRunDir(log);
  const out = path.resolve(opts.out);
  if (await exists(out)) {
    throw new Error(
      'Run log export refuses to overwrite an existing directory.'
    );
  }
  const report = await verifyRunLog(source, {
    packs: opts.packs,
    receipts: opts.receipts,
    lockfile: opts.lockfile,
    homeDir: opts.homeDir,
    requireLinkedEvidence: Boolean(
      opts.packs || opts.receipts || opts.lockfile
    ),
  });
  if (!report.ok) throw new Error(report.message);
  await mkdir(out, { recursive: true, mode: 0o700 });
  const written: string[] = [];
  for (const name of [
    RUNLOG_FILE,
    RUNLOG_SECRETS_FILE,
    RUNLOG_REDACTIONS_FILE,
    RUNLOG_CHECKPOINTS_FILE,
  ]) {
    const from = path.join(source, name);
    if (await exists(from)) {
      await copyFile(from, path.join(out, name));
      written.push(name);
    }
  }
  const entries = (await readFile(path.join(source, RUNLOG_FILE), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RunLogEntryV1);
  await writeFile(
    path.join(out, 'run.json'),
    `${JSON.stringify(entries, null, 2)}\n`,
    { mode: 0o600 }
  );
  written.push('run.json');
  const receiptsDir = path.join(out, 'receipts');
  const retrievals = entries.filter((entry) => entry.kind === 'retrieval');
  if (retrievals.length) {
    await mkdir(receiptsDir, { recursive: true, mode: 0o700 });
    for (const entry of retrievals) {
      const receiptId = String(entry.data.receiptId ?? '');
      const bytes = await resolveReceiptBytes(receiptId, opts.receipts, source);
      if (!bytes) {
        throw new Error(`Linked receipt ${receiptId} was not found.`);
      }
      const file = path.join('receipts', `${receiptId}.json`);
      await writeFile(path.join(out, file), bytes, { mode: 0o600 });
      written.push(file);
    }
  }
  if (opts.derived === 'otel') {
    const spans = entries.map((entry) => ({
      name: entry.kind,
      attributes: {
        'knolo.run.id': entry.runId,
        'knolo.run.seq': entry.seq,
        'gen_ai.operation.name': entry.kind,
      },
    }));
    await writeFile(
      path.join(out, 'otel.json'),
      `${JSON.stringify({ spans }, null, 2)}\n`,
      { mode: 0o600 }
    );
    written.push('otel.json');
  }
  if (opts.derived === 'in-toto') {
    await writeFile(
      path.join(out, 'in-toto.json'),
      `${JSON.stringify(
        {
          _type: 'https://in-toto.io/Statement/v1',
          subject: [
            { name: report.runId, digest: { sha256: report.runRoot.slice(7) } },
          ],
          predicateType: 'https://knolo.dev/runlog/v1',
          predicate: { runRoot: report.runRoot, entries: report.entries },
        },
        null,
        2
      )}\n`,
      { mode: 0o600 }
    );
    written.push('in-toto.json');
  }
  const files = [];
  for (const file of written.sort()) {
    const bytes = await readFile(path.join(out, file));
    files.push({
      file,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  const manifest: RunExportManifestV1 = {
    version: RUNLOG_EXPORT_MANIFEST_VERSION,
    runId: report.runId,
    runRoot: report.runRoot,
    files,
  };
  await writeFile(
    path.join(out, 'manifest.json'),
    `${canonicalJson(manifest)}\n`,
    { mode: 0o600 }
  );
  return manifest;
}

export async function verifyRunExport(
  exportDir: string,
  options: VerifyRunLogOptionsV1 = {}
) {
  const dir = path.resolve(exportDir);
  const manifest = JSON.parse(
    await readFile(path.join(dir, 'manifest.json'), 'utf8')
  ) as RunExportManifestV1;
  if (manifest.version !== RUNLOG_EXPORT_MANIFEST_VERSION) {
    throw new Error('Run log export manifest version is invalid.');
  }
  for (const file of manifest.files) {
    const bytes = await readFile(path.join(dir, file.file));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== file.sha256) {
      throw new Error(
        `Run log export file ${file.file} digest does not match.`
      );
    }
  }
  const receipts = options.receipts ?? path.join(dir, 'receipts');
  return verifyRunLog(dir, { ...options, receipts });
}

async function resolveRunDir(log: string): Promise<string> {
  const resolved = path.resolve(log);
  if (path.basename(resolved) === RUNLOG_FILE) return path.dirname(resolved);
  return resolved;
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function resolveReceiptBytes(
  receiptId: string,
  receipts: VerifyRunLogOptionsV1['receipts'],
  source: string
): Promise<Uint8Array | null> {
  if (typeof receipts === 'function') return receipts(receiptId);
  const dirs = [
    typeof receipts === 'string' ? receipts : null,
    source,
    path.join(source, 'receipts'),
  ].filter((item): item is string => Boolean(item));
  for (const dir of dirs) {
    for (const candidate of [
      path.join(dir, `${receiptId}.json`),
      path.join(dir, `${receiptId}.receipt.json`),
      path.join(dir, 'archive', `${receiptId}.json`),
    ]) {
      try {
        return await readFile(candidate);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  }
  return null;
}

void readdir;
