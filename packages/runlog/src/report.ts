import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';

import { canonicalJson } from './encode.js';
import { RUNLOG_FILE, type RunLogEntryV1 } from './types.js';
import { verifyRunExport } from './export.js';
import { verifyRunLog } from './verify.js';

const REPORT_VERSION = 'knolo-runlog-report-v1';
const DATA_ID = 'knolo-runlog-report-data';
const NOTE =
  'A run log shows what was recorded and that the record is intact. It does not mean the answer or the recorded actions are true or correct.';
const ABSOLUTE_PATH =
  /(?:^|[\s"'=])(?:\/(?:home|tmp|var|usr|opt|Users|private)\/|[A-Za-z]:\\)/u;

export async function renderRunReport(
  exportDir: string,
  opts: { format: 'html' | 'markdown' }
): Promise<string> {
  const snapshot = await buildSnapshot(exportDir);
  const rendered =
    opts.format === 'markdown'
      ? renderMarkdown(snapshot)
      : renderHtml(snapshot);
  assertPrivate(rendered);
  return rendered;
}

export async function verifyRunReport(
  report: string,
  exportDir: string
): Promise<{ ok: boolean; message?: string }> {
  const text = await readFile(report, 'utf8');
  const snapshot = await buildSnapshot(exportDir);
  const expected =
    text.includes('<html') || text.includes(DATA_ID)
      ? renderHtml(snapshot)
      : renderMarkdown(snapshot);
  if (text !== expected && !reportMatches(text, snapshot)) {
    return { ok: false, message: 'Run log report does not match the export.' };
  }
  const verified = await verifyRunExport(exportDir);
  if (!verified.ok) {
    return { ok: false, message: verified.message };
  }
  return { ok: true };
}

type ReportSnapshot = {
  version: string;
  runId: string;
  runRoot: string;
  verified: number;
  failed: number;
  redacted: number;
  signed: boolean;
  anchored: boolean;
  manifestSha256: string;
  steps: Array<{ seq: number; kind: string; summary: string; status: string }>;
  note: string;
};

async function buildSnapshot(exportDir: string): Promise<ReportSnapshot> {
  const dir = path.resolve(exportDir);
  const verified = await verifyRunExport(dir, { allowIncomplete: true });
  const entries = (await readFile(path.join(dir, RUNLOG_FILE), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RunLogEntryV1);
  const manifestBytes = await readFile(path.join(dir, 'manifest.json'));
  const steps = entries.map((entry) => ({
    seq: entry.seq,
    kind: entry.kind,
    summary: summarize(entry),
    status: verified.ok ? 'verified' : 'failed',
  }));
  return {
    version: REPORT_VERSION,
    runId: entries[0]?.runId ?? '',
    runRoot: verified.ok ? verified.runRoot : '',
    verified: verified.ok ? entries.length : 0,
    failed: verified.ok ? 0 : 1,
    redacted: verified.ok ? verified.redactions : 0,
    signed: verified.ok ? verified.signed : false,
    anchored: verified.ok ? verified.anchored : false,
    manifestSha256: createHash('sha256').update(manifestBytes).digest('hex'),
    steps,
    note: NOTE,
  };
}

function summarize(entry: RunLogEntryV1): string {
  if (entry.kind === 'model.call') {
    return `model ${String(entry.data.modelId ?? '')}`;
  }
  if (entry.kind === 'retrieval') {
    return `retrieval ${String(entry.data.receiptId ?? '')} pack ${String(entry.data.packDigest ?? '')}`;
  }
  if (entry.kind === 'tool.call' || entry.kind === 'tool.result') {
    return `tool ${String(entry.data.tool ?? entry.data.callId ?? '')}`;
  }
  if (entry.kind === 'approval') {
    return `approval ${String(entry.data.decision ?? '')}`;
  }
  if (entry.kind === 'run.completed' || entry.kind === 'run.failed') {
    return `answer ${String(entry.data.status ?? '')}`;
  }
  if (entry.kind === 'child.started' || entry.kind === 'child.completed') {
    return `child ${String(entry.data.childRunId ?? '')}`;
  }
  return entry.kind;
}

function renderHtml(snapshot: ReportSnapshot): string {
  const rows = snapshot.steps
    .map(
      (step) =>
        `<li>seq ${escapeHtml(String(step.seq))} ${escapeHtml(step.kind)}: ${escapeHtml(step.summary)} (${escapeHtml(step.status)})</li>`
    )
    .join('');
  const embedded = canonicalJson({
    version: snapshot.version,
    runId: snapshot.runId,
    runRoot: snapshot.runRoot,
    manifestSha256: snapshot.manifestSha256,
    verified: snapshot.verified,
    failed: snapshot.failed,
    redacted: snapshot.redacted,
  });
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Run log report</title>
</head>
<body>
  <h1>Run log report</h1>
  <p>${escapeHtml(snapshot.note)}</p>
  <p>Run: ${escapeHtml(snapshot.runId)}</p>
  <p>Root: ${escapeHtml(snapshot.runRoot)}</p>
  <p>Verified: ${snapshot.verified} Failed: ${snapshot.failed} Redacted: ${snapshot.redacted}</p>
  <p>Signed: ${snapshot.signed ? 'yes' : 'unsigned'} Anchored: ${snapshot.anchored ? 'yes' : 'no'}</p>
  <p>Export manifest digest: ${escapeHtml(snapshot.manifestSha256)}</p>
  <ol>${rows}</ol>
  <script type="application/json" id="${DATA_ID}">${embedded}</script>
</body>
</html>
`;
}

function renderMarkdown(snapshot: ReportSnapshot): string {
  const rows = snapshot.steps
    .map(
      (step) =>
        `- seq ${step.seq} ${step.kind}: ${step.summary} (${step.status})`
    )
    .join('\n');
  return `# Run log report

${snapshot.note}

- Run: ${snapshot.runId}
- Root: ${snapshot.runRoot}
- Verified: ${snapshot.verified}
- Failed: ${snapshot.failed}
- Redacted: ${snapshot.redacted}
- Signed: ${snapshot.signed ? 'yes' : 'unsigned'}
- Anchored: ${snapshot.anchored ? 'yes' : 'no'}
- Export manifest digest: ${snapshot.manifestSha256}

${rows}
`;
}

function reportMatches(text: string, snapshot: ReportSnapshot): boolean {
  return (
    text.includes(snapshot.runId) &&
    text.includes(snapshot.manifestSha256) &&
    text.includes(NOTE)
  );
}

function escapeHtml(value: string): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function assertPrivate(text: string): void {
  if (ABSOLUTE_PATH.test(text)) {
    throw new Error('Run log report must not include absolute paths.');
  }
}

void verifyRunLog;
