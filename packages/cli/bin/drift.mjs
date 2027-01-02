import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runFreshnessCli } from './freshness.mjs';
import { runHubOutdated } from './registry/outdated.mjs';
import { cachePath, lockfilePath, readLockfile } from './registry/lockfile.mjs';
import { verifyReceiptJournal } from './receipt-journal.mjs';

const DRIFT_VERSION = 'knolo-drift-report-v1';
const DATA_ID = 'knolo-drift-report-data';
const SUPPORTED_EXTENSIONS = new Set(['.md', '.txt', '.json']);
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.dfx',
  '.cargo-target',
]);
const ABSOLUTE_PATH =
  /(?:^|[\s"'=])(?:\/(?:home|tmp|var|usr|opt|Users|private)\/|[A-Za-z]:\\)/u;

export function driftUsage() {
  return `Usage: knolo drift [--month YYYY-MM] [--as-of YYYY-MM-DD] [--sources <dir>] [--previous <drift.json>] [--offline] [--receipts <export-dir>] [--pack <image.v5>] [--audit-dir <dir>] [--fail-on-drift] --out <dir>

Writes drift.json and drift.html for changed sources, overdue claims, and newer pack versions.
With no --month, uses the previous calendar month in UTC.
The first run records a source baseline. Later runs compare against --previous.
--offline makes no registry calls and marks pack registry checks as not checked.
The report does not scan its own output as a source. It is read-only on sources, packs, and the lockfile.
A freshness finding checks declared metadata. It does not verify claim truth.`;
}

export async function runDriftCli(args, options = {}) {
  const flags = parseFlags(args);
  if (!flags.out) throw new Error(driftUsage());
  const cwd = options.cwd ?? process.cwd();
  const core = requiredCore(options.core);
  const now = options.now ?? (() => new Date());
  const month = flags.month ?? previousUtcMonth(now());
  if (!/^\d{4}-\d{2}$/u.test(month)) {
    throw new Error('--month must be YYYY-MM.');
  }
  const asOf = flags.asOf ?? lastDayOfMonth(month);
  const outDir = path.resolve(cwd, flags.out);
  const jsonPath = path.join(outDir, 'drift.json');
  const htmlPath = path.join(outDir, 'drift.html');
  if (existsSync(jsonPath) || existsSync(htmlPath)) {
    throw new Error(
      'Refusing to overwrite drift output. Choose a new --out directory.'
    );
  }

  const sourcesDir = flags.sources
    ? path.resolve(cwd, flags.sources)
    : path.resolve(cwd, 'docs');
  const snapshot = await snapshotSources(sourcesDir, outDir);
  const previous = flags.previous
    ? JSON.parse(await readFile(path.resolve(cwd, flags.previous), 'utf8'))
    : null;
  if (previous && previous.version !== DRIFT_VERSION) {
    throw new Error('Previous report must be knolo-drift-report-v1.');
  }

  const sourceFindings = compareSources(snapshot, previous);
  const freshness = await collectFreshness({
    core,
    cwd,
    sourcesDir,
    asOf,
    print: () => {},
  });
  const packs = await collectPacks({
    cwd,
    month,
    offline: Boolean(flags.offline),
    fetchImpl: options.fetchImpl,
    env: options.env,
    homeDir: options.homeDir,
  });
  const receipts = await collectReceipts({
    cwd,
    receiptsDir: flags.receipts,
    packPath: flags.pack,
    sourceFindings,
    core,
  });
  const journal = flags.auditDir
    ? await journalStatus(path.resolve(cwd, flags.auditDir))
    : { present: false };

  const findings = [
    ...sourceFindings.items,
    ...freshness.findings,
    ...packs.findings,
  ];
  const compared = markPrevious(findings, previous);
  const report = {
    version: DRIFT_VERSION,
    month,
    asOf,
    generatedAt: `${asOf}T00:00:00.000Z`,
    baseline: sourceFindings.baseline,
    sources: {
      root: path.basename(sourcesDir),
      snapshot,
      added: sourceFindings.added,
      changed: sourceFindings.changed,
      removed: sourceFindings.removed,
    },
    claims: freshness.summary,
    packs: packs.summary,
    receipts,
    journal,
    findings: compared,
    note: 'A packed image proves integrity and provenance, not that the content is still current.',
  };
  assertPrivate(JSON.stringify(report));
  const html = renderHtml(report);
  assertPrivate(html);
  await mkdir(outDir, { recursive: true });
  await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, {
    mode: 0o600,
    flag: 'wx',
  });
  await writeFile(htmlPath, html, { mode: 0o600, flag: 'wx' });
  const driftCount = compared.filter(
    (item) => item.status !== 'resolved'
  ).length;
  (options.print ?? console.log)(
    JSON.stringify({
      ok: driftCount === 0,
      action: 'drift',
      out: path.basename(outDir),
      findings: driftCount,
      baseline: report.baseline,
    })
  );
  return {
    exitCode: flags.failOnDrift && driftCount > 0 ? 1 : 0,
    report,
  };
}

async function snapshotSources(sourcesDir, outDir) {
  if (!existsSync(sourcesDir)) return [];
  const files = await walk(sourcesDir);
  const snapshot = [];
  for (const filePath of files) {
    const resolved = path.resolve(filePath);
    if (resolved === path.join(outDir, 'drift.json')) continue;
    if (resolved === path.join(outDir, 'drift.html')) continue;
    if (resolved.startsWith(`${outDir}${path.sep}`)) continue;
    const bytes = await readFile(resolved);
    snapshot.push({
      path: path.relative(sourcesDir, resolved).replace(/\\/g, '/'),
      sha256: sha256(bytes),
    });
  }
  snapshot.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return snapshot;
}

function compareSources(snapshot, previous) {
  const previousSnapshot = Array.isArray(previous?.sources?.snapshot)
    ? previous.sources.snapshot
    : null;
  if (!previousSnapshot) {
    return {
      baseline: true,
      added: [],
      changed: [],
      removed: [],
      items: [],
    };
  }
  const before = new Map(
    previousSnapshot.map((item) => [item.path, item.sha256])
  );
  const after = new Map(snapshot.map((item) => [item.path, item.sha256]));
  const added = [];
  const changed = [];
  const removed = [];
  for (const [rel, digest] of after) {
    if (!before.has(rel)) added.push(rel);
    else if (before.get(rel) !== digest) changed.push(rel);
  }
  for (const rel of before.keys()) {
    if (!after.has(rel)) removed.push(rel);
  }
  const items = [
    ...added.map((rel) => finding('source-added', rel, `Source added: ${rel}`)),
    ...changed.map((rel) =>
      finding('source-changed', rel, `Source changed: ${rel}`)
    ),
    ...removed.map((rel) =>
      finding('source-removed', rel, `Source removed: ${rel}`)
    ),
  ];
  return { baseline: false, added, changed, removed, items };
}

async function collectFreshness({ core, cwd, sourcesDir, asOf, print }) {
  if (!existsSync(sourcesDir)) {
    return { summary: { checked: 0, expired: 0, findings: [] }, findings: [] };
  }
  const result = await runFreshnessCli(
    [sourcesDir, '--as-of', asOf, '--json'],
    { core, cwd, print }
  );
  const receipt = result.receipt;
  const entriesBySubject = new Map();
  for (const entry of receipt.entries ?? []) {
    const id = entry.subjectId;
    entriesBySubject.set(id, entriesBySubject.has(id) ? null : entry);
  }
  const findings = (receipt.findings ?? [])
    .filter((item) =>
      ['expired', 'expiring', 'missing-owner', 'missing-source'].includes(
        item.code
      )
    )
    .map((item) => {
      const entry = entriesBySubject.get(item.subjectId);
      if (entry === null) {
        throw new Error(
          `Duplicate freshness subject: ${item.subjectId}. Give each claim in this file a unique ID.`
        );
      }
      return finding(
        `claim-${item.code}`,
        item.path ?? item.subjectId,
        item.detail,
        item.claimId ?? entry?.claimId,
        entry?.owner
      );
    });
  return {
    summary: {
      asOf: receipt.asOf,
      expired: receipt.summary?.expired ?? 0,
      expiring: receipt.summary?.expiring ?? 0,
      findings: receipt.findings ?? [],
    },
    findings,
  };
}

async function collectPacks({ cwd, month, offline, fetchImpl, env, homeDir }) {
  const lockPath = lockfilePath(cwd);
  const lock = existsSync(lockPath)
    ? await readLockfile(lockPath)
    : { packs: {} };
  const packs = lock.packs && typeof lock.packs === 'object' ? lock.packs : {};
  const history = [];
  for (const [name, entry] of Object.entries(packs)) {
    for (const item of Array.isArray(entry?.history) ? entry.history : []) {
      if (
        typeof item?.replacedAt === 'string' &&
        item.replacedAt.startsWith(month)
      ) {
        history.push({
          name,
          version: item.version,
          sha256: item.sha256,
          replacedAt: item.replacedAt,
        });
      }
    }
  }
  const findings = history.map((item) =>
    finding(
      'pin-changed',
      item.name,
      `Pin changed for ${item.name} during ${month}`
    )
  );
  if (offline) {
    return {
      summary: {
        registry: 'not checked',
        reason: 'offline',
        history,
        newer: [],
      },
      findings,
    };
  }
  if (!existsSync(lockPath)) {
    return {
      summary: {
        registry: 'not checked',
        reason: 'no lockfile',
        history,
        newer: [],
      },
      findings,
    };
  }
  try {
    const lines = [];
    const outdated = await runHubOutdated(['--json'], {
      cwd,
      fetchImpl,
      env,
      homeDir,
      print: (line) => lines.push(line),
    });
    const newer = (outdated.report?.packs ?? []).filter(
      (row) => row.status !== 'current'
    );
    for (const row of newer) {
      findings.push(
        finding(
          'pack-newer',
          row.name,
          `Newer pack version available for ${row.name}`
        )
      );
    }
    const diffs = [];
    for (const item of history) {
      const current = packs[item.name];
      if (!current?.sha256 || !item.sha256 || !homeDir) continue;
      const previousCache = cachePath(homeDir, item.sha256);
      const currentCache = cachePath(homeDir, current.sha256);
      if (existsSync(previousCache) && existsSync(currentCache)) {
        diffs.push({
          name: item.name,
          previousSha256: item.sha256,
          currentSha256: current.sha256,
        });
      }
    }
    return {
      summary: {
        registry: outdated.report?.registry ?? null,
        history,
        newer,
        diffs,
      },
      findings,
    };
  } catch (error) {
    return {
      summary: {
        registry: 'not checked',
        reason: error instanceof Error ? error.message : String(error),
        history,
        newer: [],
      },
      findings,
    };
  }
}

async function collectReceipts({
  cwd,
  receiptsDir,
  packPath,
  sourceFindings,
  core,
}) {
  if (!receiptsDir) return { present: false, affected: [] };
  const dir = path.resolve(cwd, receiptsDir);
  const manifestPath = path.join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    return { present: false, affected: [] };
  }
  const changed = new Set([
    ...sourceFindings.changed,
    ...sourceFindings.removed,
  ]);
  const affected = [];
  const names = (await readdir(dir)).filter((name) =>
    name.endsWith('.receipt.json')
  );
  for (const name of names) {
    const bundle = JSON.parse(await readFile(path.join(dir, name), 'utf8'));
    const receiptId = bundle?.receipt?.receiptId ?? bundle?.receiptId ?? name;
    if (packPath && core?.verifyKnoloReceiptBundleV1) {
      const bytes = await readFile(path.resolve(cwd, packPath));
      core.verifyKnoloReceiptBundleV1(bundle, bytes);
    }
    const sources = citedPaths(bundle);
    if (
      sources.some(
        (item) =>
          changed.has(item) || [...changed].some((rel) => item.endsWith(rel))
      )
    ) {
      affected.push({ receiptId, sources });
    }
  }
  return { present: true, affected };
}

function citedPaths(bundle) {
  const returned = bundle?.receipt?.returned ?? bundle?.returned ?? [];
  if (!Array.isArray(returned)) return [];
  return returned
    .map((item) => item?.path ?? item?.source)
    .filter((value) => typeof value === 'string');
}

async function journalStatus(auditDir) {
  if (!existsSync(path.join(auditDir, 'journal.jsonl'))) {
    return { present: false };
  }
  const result = await verifyReceiptJournal(auditDir);
  return {
    present: true,
    ok: Boolean(result.ok),
    entries: result.entries ?? 0,
    firstFailure: result.firstFailure ?? null,
  };
}

function findingSubject(subject, claimId) {
  return claimId ? `${subject}#${claimId}` : subject;
}

function markPrevious(findings, previous) {
  // Older reports stored the claim ID separately but left it out of the row ID.
  const open = (previous?.findings ?? [])
    .filter((item) => item.status !== 'resolved')
    .map((item) =>
      item.claimId
        ? {
            ...item,
            id: `${item.kind}:${findingSubject(item.subject, item.claimId)}`,
          }
        : item
    );
  const previousIds = new Set(open.map((item) => item.id));
  const currentIds = new Set(findings.map((item) => item.id));
  const marked = findings.map((item) => ({
    ...item,
    status: previousIds.has(item.id) ? 'still-open' : previous ? 'new' : 'open',
  }));
  for (const item of open) {
    if (!currentIds.has(item.id)) marked.push({ ...item, status: 'resolved' });
  }
  return marked;
}

function finding(kind, subject, detail, claimId = null, owner = null) {
  return {
    id: `${kind}:${findingSubject(subject, claimId)}`,
    kind,
    subject,
    detail,
    ...(claimId ? { claimId } : {}),
    ...(typeof owner === 'string' && owner.trim() ? { owner } : {}),
  };
}

function renderHtml(report) {
  const rows = report.findings
    .map((item) => {
      const owner =
        item.owner ?? (item.kind?.startsWith('claim-') ? 'not recorded' : '');
      return `<tr>
        <td>${escapeHtml(item.status)}</td>
        <td>${escapeHtml(item.kind)}</td>
        <td>${escapeHtml(findingSubject(item.subject, item.claimId))}</td>
        <td>${escapeHtml(owner)}</td>
        <td>${escapeHtml(item.detail)}</td>
      </tr>`;
    })
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Knolo drift report ${escapeHtml(report.month)}</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; color: #111; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ccc; padding: 0.4rem 0.6rem; text-align: left; }
  </style>
</head>
<body>
  <h1>Knolo drift report for ${escapeHtml(report.month)}</h1>
  <p>${escapeHtml(report.note)}</p>
  <p>As of ${escapeHtml(report.asOf)}. Registry: ${escapeHtml(String(report.packs.registry))}.</p>
  <p>${report.baseline ? 'This run is a source baseline.' : 'Sources were compared with the previous report.'}</p>
  <table>
    <thead><tr>
      <th>Status</th><th>Kind</th><th>Subject</th><th>Owner</th><th>Detail</th>
    </tr></thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
  <script type="application/json" id="${DATA_ID}">${escapeHtml(JSON.stringify(report))}</script>
</body>
</html>
`;
}

async function walk(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await walk(full)));
    } else if (
      entry.isFile() &&
      SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
    ) {
      out.push(full);
    }
  }
  return out;
}

function parseFlags(args) {
  const flags = { offline: false, failOnDrift: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--offline') {
      flags.offline = true;
      continue;
    }
    if (arg === '--fail-on-drift') {
      flags.failOnDrift = true;
      continue;
    }
    if (
      arg === '--month' ||
      arg === '--as-of' ||
      arg === '--sources' ||
      arg === '--previous' ||
      arg === '--out' ||
      arg === '--receipts' ||
      arg === '--pack' ||
      arg === '--audit-dir'
    ) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      index += 1;
      if (arg === '--as-of') flags.asOf = value.trim();
      else if (arg === '--month') flags.month = value.trim();
      else if (arg === '--sources') flags.sources = value;
      else if (arg === '--previous') flags.previous = value;
      else if (arg === '--out') flags.out = value;
      else if (arg === '--receipts') flags.receipts = value;
      else if (arg === '--pack') flags.pack = value;
      else flags.auditDir = value;
      continue;
    }
    throw new Error(driftUsage());
  }
  return flags;
}

function previousUtcMonth(date) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const previous =
    month === 0 ? { year: year - 1, month: 12 } : { year, month };
  return `${previous.year}-${String(previous.month).padStart(2, '0')}`;
}

function lastDayOfMonth(month) {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, mon, 0));
  return date.toISOString().slice(0, 10);
}

function requiredCore(core) {
  if (!core?.checkKnowledgeFreshnessEntriesV1) {
    throw new Error('Could not load @knolo/core for knolo drift.');
  }
  return core;
}

function assertPrivate(text) {
  if (ABSOLUTE_PATH.test(text)) {
    throw new Error('Drift report refused to include an absolute path.');
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function pathExists(target) {
  try {
    await lstat(target);
    return true;
  } catch {
    return false;
  }
}
