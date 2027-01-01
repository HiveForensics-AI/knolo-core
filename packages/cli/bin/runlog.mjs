import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

function usageVerify() {
  return 'Usage: knolo verify-run <run-log> [--packs <dir>] [--receipts <dir>] [--lock <knolo.lock.json>] [--answer <file>] [--expect-root <digest>] [--allow-incomplete] [--json] [--keys <file>] [--timestamp-roots <file>] [--journal <dir>] [--require-signature] [--require-anchor]';
}

function usageRun() {
  return 'Usage: knolo run redact <run-log> --seq <n> --field <name> --out <dir> [--remove-local]\n       knolo run seal <run-log> --key <path> [--key-id <id>] [--anchor rfc3161 --tsa <url>]\n       knolo run export <run-log> --out <dir> [--packs <dir>] [--receipts <dir>] [--derived otel|in-toto]\n       knolo run report <export-dir> --out <report.html> [--format html|markdown]\n       knolo run report verify --report <report.html> --from <export-dir>\n       knolo run journal <run-log> --audit-dir <dir>\n       knolo run tree <run-log> --runs <dir>';
}

export async function runRunLogCli(command, args, options = {}) {
  if (command === 'verify-run') return verifyRun(args, options);
  if (command === 'run') return runCommand(args, options);
  throw new Error(usageVerify());
}

async function verifyRun(args, options) {
  const { positional, flags } = parseFlags(args, [
    '--packs',
    '--receipts',
    '--lock',
    '--answer',
    '--expect-root',
    '--keys',
    '--timestamp-roots',
    '--journal',
  ]);
  if (positional.length !== 1) throw usageError(usageVerify());
  const cwd = options.cwd ?? process.cwd();
  const target = path.resolve(cwd, positional[0]);
  const runlog = await import('@knolo/runlog');
  const answer = flags.answer
    ? await readFile(path.resolve(cwd, flags.answer), 'utf8')
    : undefined;
  const verifyOptions = {
    packs: flags.packs ? path.resolve(cwd, flags.packs) : undefined,
    receipts: flags.receipts ? path.resolve(cwd, flags.receipts) : undefined,
    lockfile: flags.lock ? path.resolve(cwd, flags.lock) : undefined,
    homeDir: options.homeDir ?? homedir(),
    answer,
    expectedRoot: flags['expect-root'],
    allowIncomplete: flags['allow-incomplete'] === true,
    requireSignature: flags['require-signature'] === true,
    requireAnchor: flags['require-anchor'] === true,
    journal: flags.journal ? path.resolve(cwd, flags.journal) : undefined,
    keys: flags.keys
      ? await runlog.loadKeyringFile(path.resolve(cwd, flags.keys))
      : undefined,
    timestampRoots: flags['timestamp-roots']
      ? await loadTimestampRoots(path.resolve(cwd, flags['timestamp-roots']))
      : undefined,
  };
  const report = existsSync(path.join(target, 'manifest.json'))
    ? await runlog.verifyRunExport(target, verifyOptions)
    : await runlog.verifyRunLog(target, verifyOptions);
  const print = options.print ?? console.log;
  if (flags.json) {
    print(JSON.stringify(report, null, 2));
  } else if (report.ok) {
    print(
      `ok ${report.runId} entries=${report.entries} root=${report.runRoot} redactions=${report.redactions} signed=${report.signed} anchored=${report.anchored}`
    );
  }
  if (!report.ok) {
    const seq = report.seq === null ? '-' : String(report.seq);
    const error = new Error(
      `run log verify failed at seq ${seq}: ${report.message}`
    );
    error.exitCode = 1;
    throw error;
  }
  return report;
}

async function runCommand(args, options) {
  const action = args[0];
  if (action === 'redact') return redactRun(args.slice(1), options);
  if (action === 'seal') return sealRun(args.slice(1), options);
  if (action === 'export') return exportRun(args.slice(1), options);
  if (action === 'report') return reportRun(args.slice(1), options);
  if (action === 'journal') return journalRun(args.slice(1), options);
  if (action === 'tree') return treeRun(args.slice(1), options);
  throw usageError(usageRun());
}

async function redactRun(args, options) {
  const { positional, flags, pairs } = parseRedactFlags(args);
  if (positional.length !== 1 || !flags.out || pairs.length === 0) {
    throw usageError(usageRun());
  }
  const cwd = options.cwd ?? process.cwd();
  const source = path.resolve(cwd, positional[0]);
  const out = path.resolve(cwd, flags.out);
  const { redactRunLog } = await import('@knolo/runlog');
  const result = await redactRunLog({
    source,
    out,
    fields: pairs,
    removeLocal: flags['remove-local'] === true,
  });
  (options.print ?? console.log)(
    JSON.stringify(
      {
        ok: true,
        out,
        runRoot: result.runRoot,
        redacted: result.redacted,
      },
      null,
      2
    )
  );
  return result;
}

async function sealRun(args, options) {
  const { positional, flags } = parseFlags(args, [
    '--key',
    '--key-id',
    '--anchor',
    '--tsa',
  ]);
  if (positional.length !== 1 || !flags.key) throw usageError(usageRun());
  if (
    (flags.anchor || flags.tsa) &&
    (flags.anchor !== 'rfc3161' || !flags.tsa)
  ) {
    throw usageError('Seal anchor requires --anchor rfc3161 --tsa <url>.');
  }
  const cwd = options.cwd ?? process.cwd();
  const log = path.resolve(cwd, positional[0]);
  const runlog = await import('@knolo/runlog');
  // Signing appends a checkpoint, so reject malformed timestamp options first.
  let timestampProvider;
  if (flags.anchor) {
    try {
      new URL(flags.tsa);
      timestampProvider = new runlog.Rfc3161TimestampProvider(flags.tsa);
    } catch {
      throw usageError('Seal timestamp URL must be an absolute HTTP(S) URL.');
    }
  }
  const checkpoint = await runlog.signRunCheckpoint(
    log,
    runlog.signerFromKeyFile(
      path.resolve(cwd, flags.key),
      flags['key-id'] ?? 'runlog-1'
    )
  );
  let sealed = checkpoint;
  if (timestampProvider) {
    sealed = await runlog.anchorRunCheckpoint(
      log,
      checkpoint,
      timestampProvider
    );
  }
  (options.print ?? console.log)(JSON.stringify(sealed, null, 2));
  return sealed;
}

async function exportRun(args, options) {
  const { positional, flags } = parseFlags(args, [
    '--out',
    '--packs',
    '--receipts',
    '--derived',
  ]);
  if (positional.length !== 1 || !flags.out) throw usageError(usageRun());
  const cwd = options.cwd ?? process.cwd();
  const { exportRunLog } = await import('@knolo/runlog');
  const manifest = await exportRunLog(path.resolve(cwd, positional[0]), {
    out: path.resolve(cwd, flags.out),
    packs: flags.packs ? path.resolve(cwd, flags.packs) : undefined,
    receipts: flags.receipts ? path.resolve(cwd, flags.receipts) : undefined,
    derived: flags.derived,
  });
  (options.print ?? console.log)(JSON.stringify(manifest, null, 2));
  return manifest;
}

async function reportRun(args, options) {
  const cwd = options.cwd ?? process.cwd();
  const runlog = await import('@knolo/runlog');
  if (args[0] === 'verify') {
    const { flags } = parseFlags(args.slice(1), ['--report', '--from']);
    if (!flags.report || !flags.from) throw usageError(usageRun());
    const result = await runlog.verifyRunReport(
      path.resolve(cwd, flags.report),
      path.resolve(cwd, flags.from)
    );
    if (!result.ok) {
      const error = new Error(
        result.message ?? 'Run log report verify failed.'
      );
      error.exitCode = 1;
      throw error;
    }
    (options.print ?? console.log)(JSON.stringify(result, null, 2));
    return result;
  }
  const { positional, flags } = parseFlags(args, ['--out', '--format']);
  if (positional.length !== 1 || !flags.out) throw usageError(usageRun());
  const out = path.resolve(cwd, flags.out);
  if (existsSync(out)) {
    throw new Error('Run log report refuses to overwrite an existing file.');
  }
  const format = flags.format === 'markdown' ? 'markdown' : 'html';
  const rendered = await runlog.renderRunReport(
    path.resolve(cwd, positional[0]),
    { format }
  );
  await writeFile(out, rendered, { mode: 0o600, flag: 'wx' });
  (options.print ?? console.log)(
    JSON.stringify({ ok: true, out: path.basename(out) }, null, 2)
  );
  return { ok: true, out };
}

async function journalRun(args, options) {
  const { positional, flags } = parseFlags(args, ['--audit-dir']);
  if (positional.length !== 1 || !flags['audit-dir']) {
    throw usageError(usageRun());
  }
  const cwd = options.cwd ?? process.cwd();
  const log = path.resolve(cwd, positional[0]);
  const { verifyRunLog } = await import('@knolo/runlog');
  const report = await verifyRunLog(log);
  if (!report.ok) {
    const error = new Error(report.message);
    error.exitCode = 1;
    throw error;
  }
  const { readRunLog } = await import('@knolo/runlog');
  const entries = await readRunLog(
    path.basename(log) === 'run.jsonl' ? path.dirname(log) : log
  );
  const receiptIds = entries
    .filter((entry) => entry.kind === 'retrieval')
    .map((entry) => String(entry.data.receiptId));
  const { appendRunJournalEntry } = await import('./receipt-journal.mjs');
  const recorded = await appendRunJournalEntry(
    path.resolve(cwd, flags['audit-dir']),
    {
      runId: report.runId,
      runRoot: report.runRoot,
      receiptIds,
      recordedAt: new Date().toISOString(),
    }
  );
  (options.print ?? console.log)(JSON.stringify(recorded, null, 2));
  return recorded;
}

async function treeRun(args, options) {
  const { positional, flags } = parseFlags(args, [
    '--runs',
    '--packs',
    '--receipts',
    '--journal',
  ]);
  if (positional.length !== 1 || !flags.runs) throw usageError(usageRun());
  const cwd = options.cwd ?? process.cwd();
  const runsDir = path.resolve(cwd, flags.runs);
  const { verifyRunTree } = await import('@knolo/runlog');
  const report = await verifyRunTree(path.resolve(cwd, positional[0]), {
    resolveRun: async (runId) => {
      const candidate = path.join(runsDir, runId);
      return existsSync(candidate) ? candidate : null;
    },
    packs: flags.packs ? path.resolve(cwd, flags.packs) : undefined,
    receipts: flags.receipts ? path.resolve(cwd, flags.receipts) : undefined,
    journal: flags.journal ? path.resolve(cwd, flags.journal) : undefined,
  });
  if (!report.ok) {
    const error = new Error(report.message);
    error.exitCode = 1;
    throw error;
  }
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}

async function loadTimestampRoots(file) {
  const parsed = JSON.parse(await readFile(file, 'utf8'));
  const values = Array.isArray(parsed) ? parsed : parsed.keys;
  if (!Array.isArray(values)) {
    throw new Error('Timestamp roots must be a JSON array.');
  }
  return values.map((value) => Buffer.from(String(value), 'base64'));
}

function parseFlags(args, valued) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (
      arg === '--json' ||
      arg === '--allow-incomplete' ||
      arg === '--require-signature' ||
      arg === '--require-anchor'
    ) {
      flags[arg.slice(2)] = true;
      continue;
    }
    if (valued.includes(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw usageError(`${arg} requires a value.`);
      }
      index += 1;
      flags[arg.slice(2)] = value;
      continue;
    }
    if (arg.startsWith('--')) throw usageError(`Unknown option ${arg}.`);
    positional.push(arg);
  }
  return { positional, flags };
}

function parseRedactFlags(args) {
  const positional = [];
  const flags = {};
  const seqs = [];
  const fields = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--remove-local') {
      flags['remove-local'] = true;
      continue;
    }
    if (arg === '--out' || arg === '--seq' || arg === '--field') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw usageError(`${arg} requires a value.`);
      }
      index += 1;
      if (arg === '--out') flags.out = value;
      else if (arg === '--seq') seqs.push(value);
      else fields.push(value);
      continue;
    }
    if (arg.startsWith('--')) throw usageError(`Unknown option ${arg}.`);
    positional.push(arg);
  }
  if (seqs.length !== fields.length) {
    throw usageError('Each --seq needs a matching --field.');
  }
  const pairs = seqs.map((seq, index) => {
    const parsed = Number(seq);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw usageError('--seq must be a non-negative integer.');
    }
    return { seq: parsed, field: fields[index] };
  });
  return { positional, flags, pairs };
}

function usageError(message) {
  const error = new Error(message);
  error.exitCode = 2;
  return error;
}
