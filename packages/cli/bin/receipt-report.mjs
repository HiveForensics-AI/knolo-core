import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REPORT_VERSION = 'knolo-receipt-report-v1';
const EXPORT_MANIFEST_VERSION = 'knolo-receipt-export-manifest-v1';
const DATA_ID = 'knolo-receipt-report-data';
const ABSOLUTE_PATH =
  /(?:^|[\s"'=])(?:\/(?:home|tmp|var|usr|opt|Users|private)\/|[A-Za-z]:\\)/u;

export function reportUsage() {
  return `Usage: knolo receipt report --from <export-dir> --pack <image | publisher/slug@version> --out <report.html> [--previous <export-dir>] [--title <text>] [--audit-dir <dir>] [--answers <dir>]
       knolo receipt report verify --report <report.html> --from <export-dir> --pack <image | publisher/slug@version>

Turns a receipt export --all directory into one self-contained HTML report.
Verify recomputes bundle checks and the embedded digests. A tampered bundle fails.
The report honors export redaction. It omits caller identity, absolute paths, tokens, and environment details.
A receipt proves which knowledge version and evidence were used. It does not mean the content is true.`;
}

export async function runReceiptReportCli(args, options = {}) {
  if (args[0] === 'verify') return verifyReport(args.slice(1), options);
  return writeReport(args, options);
}

async function writeReport(args, options) {
  const flags = parseReportFlags(args);
  if (!flags.from || !flags.out || !flags.pack) throw new Error(reportUsage());
  const cwd = options.cwd ?? process.cwd();
  const snapshot = await buildSnapshot(flags, options, cwd);
  const html = renderHtml(snapshot);
  assertPrivate(html);
  const outPath = path.resolve(cwd, flags.out);
  if (existsSync(outPath)) {
    throw new Error(
      `Refusing to overwrite ${path.basename(outPath)}. Choose a new --out path. Nothing was written.`
    );
  }
  await writeFile(outPath, html, { mode: 0o600, flag: 'wx' });
  (options.print ?? console.log)(
    JSON.stringify({
      ok: snapshot.summary.failed === 0,
      action: 'report',
      out: path.basename(outPath),
      receiptCount: snapshot.receiptCount,
      verified: snapshot.summary.verified,
      failed: snapshot.summary.failed,
    })
  );
  return snapshot;
}

async function verifyReport(args, options) {
  const flags = parseReportFlags(args);
  if (!flags.report || !flags.from || !flags.pack)
    throw new Error(reportUsage());
  const cwd = options.cwd ?? process.cwd();
  const html = await readFile(path.resolve(cwd, flags.report), 'utf8');
  const embedded = extractEmbedded(html);
  const snapshot = await buildSnapshot(
    { ...flags, title: embedded.title, previous: flags.previous },
    options,
    cwd,
    { generatedAt: embedded.generatedAt }
  );
  const mismatches = [];
  if (embedded.version !== REPORT_VERSION) {
    mismatches.push('report version does not match');
  }
  if (embedded.manifestSha256 !== snapshot.manifestSha256) {
    mismatches.push('export manifest digest does not match');
  }
  if (embedded.receiptCount !== snapshot.receiptCount) {
    mismatches.push('receipt count does not match');
  }
  const embeddedIds = (embedded.receipts ?? []).map((item) => item.receiptId);
  const liveIds = snapshot.receipts.map((item) => item.receiptId);
  if (JSON.stringify(embeddedIds) !== JSON.stringify(liveIds)) {
    mismatches.push('receipt ids do not match the export');
  }
  for (const [index, live] of snapshot.receipts.entries()) {
    const recorded = embedded.receipts?.[index];
    if (!recorded) continue;
    if (recorded.bundleSha256 !== live.bundleSha256) {
      mismatches.push(`bundle digest mismatch for ${live.receiptId}`);
    }
    if (Boolean(recorded.verification?.ok) !== Boolean(live.verification.ok)) {
      mismatches.push(`verification result mismatch for ${live.receiptId}`);
    }
  }
  if (snapshot.summary.failed > 0) {
    mismatches.push('one or more bundles failed verification');
  }
  const result = {
    ok: mismatches.length === 0,
    version: REPORT_VERSION,
    receiptCount: snapshot.receiptCount,
    failed: snapshot.summary.failed,
    mismatches,
  };
  (options.print ?? console.log)(JSON.stringify(result, null, 2));
  if (!result.ok) {
    throw new Error(mismatches[0] ?? 'Receipt report verification failed.');
  }
  return result;
}

async function buildSnapshot(flags, options, cwd, extras = {}) {
  const core = requiredCore(options.core);
  const fromDir = path.resolve(cwd, flags.from);
  const manifestPath = path.join(fromDir, 'manifest.json');
  const manifestBytes = await readFile(manifestPath);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  if (manifest?.version !== EXPORT_MANIFEST_VERSION) {
    throw new Error('Export manifest version is unsupported.');
  }
  const packBytes = await readPackBytes(flags.pack, cwd, options, core);
  const objectPaths = objectPathMap(core, packBytes);
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  const receipts = [];
  const packs = [];
  const seenPacks = new Set();
  for (const entry of entries) {
    const fileName = safeName(entry.file);
    const bundlePath = path.join(fromDir, fileName);
    const raw = await readFile(bundlePath);
    const bundleSha256 = `sha256-${digest(raw)}`;
    let bundle;
    try {
      bundle = JSON.parse(raw.toString('utf8'));
    } catch {
      receipts.push({
        receiptId: String(entry.receiptId ?? fileName),
        createdAt: entry.createdAt ?? null,
        query: null,
        redactedCaller: Boolean(manifest.redactedCaller),
        pack: publicPack(entry.pack),
        sources: [],
        bundleSha256,
        verification: { ok: false, reason: 'bundle is not valid JSON' },
      });
      continue;
    }
    const receipt =
      bundle.receipt && typeof bundle.receipt === 'object'
        ? bundle.receipt
        : {};
    const redactedCaller = Boolean(
      bundle.redacted?.caller || manifest.redactedCaller
    );
    let verification;
    try {
      const report = core.verifyKnoloReceiptBundleV1(bundle, packBytes);
      verification = {
        ok: true,
        integrity: report.integrity,
        verificationLevel: report.verificationLevel ?? 'record-digest',
        decision: report.decision ?? null,
      };
    } catch (error) {
      verification = {
        ok: false,
        reason: publicReason(error),
      };
    }
    const pack = publicPack(bundle.pack ?? entry.pack);
    const packKey = `${pack.byteSha256 ?? ''}:${pack.stateRoot ?? ''}:${pack.reference ?? ''}`;
    if (!seenPacks.has(packKey)) {
      seenPacks.add(packKey);
      packs.push(pack);
    }
    receipts.push({
      receiptId: String(receipt.receiptId ?? entry.receiptId ?? fileName),
      createdAt:
        typeof receipt.createdAt === 'string'
          ? receipt.createdAt
          : (entry.createdAt ?? null),
      query: typeof receipt.query === 'string' ? receipt.query : null,
      redactedCaller,
      caller: redactedCaller ? null : publicCaller(receipt.caller),
      pack,
      sources: citedSources(receipt, objectPaths),
      bundleSha256,
      verification,
    });
  }
  const summary = {
    verified: receipts.filter((item) => item.verification.ok).length,
    failed: receipts.filter((item) => !item.verification.ok).length,
    redacted: receipts.filter((item) => item.redactedCaller).length,
  };
  const snapshot = {
    version: REPORT_VERSION,
    title: flags.title || 'Knolo receipt report',
    generatedAt: extras.generatedAt ?? new Date().toISOString(),
    receiptCount: receipts.length,
    manifestSha256: `sha256-${digest(manifestBytes)}`,
    packs,
    summary,
    receipts,
    note: 'A receipt proves which knowledge version and evidence were used. It does not mean the content is true.',
  };
  if (flags.previous) {
    snapshot.previous = await previousChanges(
      path.resolve(cwd, flags.previous),
      receipts,
      packs
    );
  }
  if (flags.auditDir) {
    snapshot.journal = await journalStatus(path.resolve(cwd, flags.auditDir));
  }
  if (flags.answers) {
    snapshot.answers = await answerBindings(
      path.resolve(cwd, flags.answers),
      receipts
    );
  }
  return snapshot;
}

async function previousChanges(previousDir, receipts, packs) {
  const manifest = JSON.parse(
    await readFile(path.join(previousDir, 'manifest.json'), 'utf8')
  );
  const previousIds = new Set(
    (manifest.entries ?? []).map((entry) => entry.receiptId)
  );
  const previousPacks = (manifest.entries ?? []).map((entry) =>
    publicPack(entry.pack)
  );
  const added = receipts
    .filter((item) => !previousIds.has(item.receiptId))
    .map((item) => item.receiptId);
  const packPinChanges = [];
  for (const pack of packs) {
    const match = previousPacks.find(
      (item) =>
        item.byteSha256 === pack.byteSha256 && item.stateRoot === pack.stateRoot
    );
    if (!match) packPinChanges.push(pack);
  }
  return { added, packPinChanges };
}

async function journalStatus(auditDir) {
  const { verifyReceiptJournal } = await import('./receipt-journal.mjs');
  try {
    const result = await verifyReceiptJournal(auditDir);
    return {
      ok: result?.ok === true,
      entries: result?.entries ?? 0,
      ...(result?.ok === true
        ? {}
        : {
            reason: publicReason(
              result?.firstFailure ?? 'journal verify failed'
            ),
          }),
    };
  } catch (error) {
    return { ok: false, reason: publicReason(error) };
  }
}

async function answerBindings(answersDir, receipts) {
  const names = (await readdir(answersDir)).filter((name) =>
    name.endsWith('.json')
  );
  const receiptIds = new Set(receipts.map((item) => item.receiptId));
  const answers = [];
  for (const name of names.sort()) {
    const record = JSON.parse(
      await readFile(path.join(answersDir, name), 'utf8')
    );
    const ids = Array.isArray(record.receipts)
      ? record.receipts.map((item) => item.receiptId)
      : [];
    answers.push({
      file: name,
      version: record.version ?? null,
      answerSha256: record.answerSha256 ?? null,
      receiptIds: ids,
      receiptsPresent: ids.every((id) => receiptIds.has(id)),
    });
  }
  return answers;
}

function renderHtml(snapshot) {
  const rows = snapshot.receipts
    .map((item) => {
      const sources = item.sources
        .map((source) => {
          const label = source.path
            ? `${source.path} [${source.start}, ${source.end})`
            : `${source.objectId} [${source.start}, ${source.end})`;
          return `<li>${escapeHtml(label)}</li>`;
        })
        .join('');
      const status = item.verification.ok
        ? 'pass'
        : `fail: ${item.verification.reason ?? 'verification failed'}`;
      return `<section>
  <h2>${escapeHtml(item.receiptId)}</h2>
  <p>Time: ${escapeHtml(item.createdAt ?? 'unknown')}</p>
  <p>Query: ${escapeHtml(item.query ?? '')}</p>
  <p>Pack pin: ${escapeHtml(item.pack.byteSha256 ?? '')} / ${escapeHtml(item.pack.stateRoot ?? '')}</p>
  <p>Verification: ${escapeHtml(status)}</p>
  <p>Verification level: ${escapeHtml(item.verification.verificationLevel ?? (item.verification.ok ? 'record-digest' : 'failed'))}</p>
  <p>Cited sources</p>
  <ul>${sources || '<li>none</li>'}</ul>
</section>`;
    })
    .join('\n');
  const previous = snapshot.previous
    ? `<section>
  <h2>Changes since the previous export</h2>
  <p>Added receipts: ${escapeHtml(snapshot.previous.added.join(', ') || 'none')}</p>
  <p>Pack pin changes: ${escapeHtml(
    snapshot.previous.packPinChanges
      .map((pack) => pack.byteSha256)
      .join(', ') || 'none'
  )}</p>
</section>`
    : '';
  const journal = snapshot.journal
    ? `<section><h2>Journal</h2><p>${escapeHtml(
        snapshot.journal.ok ? 'pass' : `fail: ${snapshot.journal.reason ?? ''}`
      )}</p></section>`
    : '';
  const answers = snapshot.answers
    ? `<section><h2>Answer binding</h2><ul>${snapshot.answers
        .map(
          (item) =>
            `<li>${escapeHtml(item.file)} ${escapeHtml(item.version ?? '')} receipts ${item.receiptsPresent ? 'present' : 'missing'}</li>`
        )
        .join('')}</ul></section>`
    : '';
  const payload = JSON.stringify(snapshot).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(snapshot.title)}</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; line-height: 1.4; }
    section { border-top: 1px solid #ccc; padding: 1rem 0; }
    .fail { color: #8a1c1c; }
  </style>
</head>
<body>
  <h1>${escapeHtml(snapshot.title)}</h1>
  <p>Generated: ${escapeHtml(snapshot.generatedAt)}</p>
  <p>Receipts: ${snapshot.receiptCount}</p>
  <p>Export manifest digest: ${escapeHtml(snapshot.manifestSha256)}</p>
  <p>Verified: ${snapshot.summary.verified}. Failed: ${snapshot.summary.failed}. Redacted: ${snapshot.summary.redacted}.</p>
  <p>${escapeHtml(snapshot.note)}</p>
  ${previous}
  ${journal}
  ${answers}
  ${rows}
  <script type="application/json" id="${DATA_ID}">${payload}</script>
</body>
</html>
`;
}

function extractEmbedded(html) {
  const match = html.match(
    new RegExp(
      `<script type="application/json" id="${DATA_ID}">([\\s\\S]*?)</script>`
    )
  );
  if (!match) throw new Error('Report is missing embedded receipt data.');
  return JSON.parse(match[1]);
}

function citedSources(receipt, objectPaths) {
  const returned = Array.isArray(receipt.returned) ? receipt.returned : [];
  return returned.map((item) => ({
    objectId: typeof item.objectId === 'string' ? item.objectId : '',
    start: Number.isInteger(item.start) ? item.start : 0,
    end: Number.isInteger(item.end) ? item.end : 0,
    path: objectPaths.get(item.objectId) ?? null,
  }));
}

function objectPathMap(core, bytes) {
  const map = new Map();
  try {
    const image = core.mountKnowledgeImageV5(bytes);
    for (const object of image.objects ?? []) {
      const source = object?.meta?.path;
      if (typeof object?.id === 'string' && typeof source === 'string') {
        map.set(object.id, source);
      }
    }
  } catch {
    // Verification still runs without source paths.
  }
  return map;
}

async function readPackBytes(spec, cwd, options, core) {
  if (/^https?:\/\//i.test(spec)) {
    throw new Error('Receipt report does not contact a registry.');
  }
  const packMatch = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/.exec(spec);
  if (!packMatch) {
    return readFile(path.resolve(cwd, spec));
  }
  const { cachePath } = await import('./registry/lockfile.mjs');
  const homeDir = options.homeDir ?? (await import('node:os')).homedir();
  const lockPath = path.resolve(cwd, 'knolo.lock.json');
  const lock = JSON.parse(await readFile(lockPath, 'utf8'));
  const name = `${packMatch[1]}/${packMatch[2]}`;
  const entry = lock.packs?.[name];
  if (!entry) {
    throw new Error(
      `Pack ${spec} is not in knolo.lock.json. Receipt report does not contact a registry.`
    );
  }
  let sha256 = entry.sha256;
  if (String(entry.version) !== packMatch[3]) {
    const history = Array.isArray(entry.history) ? entry.history : [];
    const past = [...history]
      .reverse()
      .find((item) => item && String(item.version) === packMatch[3]);
    if (!past?.sha256) {
      throw new Error(
        `Lockfile pins ${name} at ${entry.version}. Receipt report does not contact a registry.`
      );
    }
    sha256 = past.sha256;
  }
  const bytes = await readFile(cachePath(homeDir, sha256));
  if (digest(bytes) !== sha256) {
    throw new Error('Image bytes do not match the lockfile pin.');
  }
  core.mountKnowledgeImageV5(bytes);
  return bytes;
}

function parseReportFlags(args) {
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (
      arg === '--from' ||
      arg === '--out' ||
      arg === '--previous' ||
      arg === '--title' ||
      arg === '--pack' ||
      arg === '--report' ||
      arg === '--audit-dir' ||
      arg === '--answers'
    ) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      index += 1;
      if (arg === '--from') flags.from = value;
      else if (arg === '--out') flags.out = value;
      else if (arg === '--previous') flags.previous = value;
      else if (arg === '--title') flags.title = value;
      else if (arg === '--pack') flags.pack = value;
      else if (arg === '--report') flags.report = value;
      else if (arg === '--audit-dir') flags.auditDir = value;
      else flags.answers = value;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}.`);
    throw new Error(reportUsage());
  }
  return flags;
}

function publicPack(pack) {
  if (!pack || typeof pack !== 'object') {
    return { byteSha256: null, stateRoot: null };
  }
  return {
    byteSha256: typeof pack.byteSha256 === 'string' ? pack.byteSha256 : null,
    stateRoot: typeof pack.stateRoot === 'string' ? pack.stateRoot : null,
    ...(typeof pack.reference === 'string'
      ? { reference: pack.reference }
      : {}),
  };
}

function publicCaller(caller) {
  if (!caller || typeof caller !== 'object') return null;
  return {
    ...(typeof caller.agentId === 'string' ? { agentId: caller.agentId } : {}),
  };
}

function publicReason(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(ABSOLUTE_PATH, ' [path omitted]');
}

function safeName(name) {
  if (typeof name !== 'string' || name.includes('/') || name.includes('\\')) {
    throw new Error('Export manifest file name is invalid.');
  }
  return name;
}

function assertPrivate(html) {
  if (ABSOLUTE_PATH.test(html)) {
    throw new Error('Report included an absolute path. Nothing was written.');
  }
}

function requiredCore(core) {
  if (
    typeof core?.verifyKnoloReceiptBundleV1 !== 'function' ||
    typeof core?.mountKnowledgeImageV5 !== 'function'
  ) {
    throw new Error('Could not load @knolo/core for the receipt report.');
  }
  return core;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export { REPORT_VERSION };
