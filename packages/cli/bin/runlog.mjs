import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

function usageVerify() {
  return 'Usage: knolo verify-run <run-log> [--packs <dir>] [--receipts <dir>] [--lock <knolo.lock.json>] [--answer <file>] [--expect-root <digest>] [--allow-incomplete] [--json]';
}

function usageRun() {
  return 'Usage: knolo run redact <run-log> --seq <n> --field <name> --out <dir> [--remove-local]';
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
  ]);
  if (positional.length !== 1) throw usageError(usageVerify());
  const cwd = options.cwd ?? process.cwd();
  const { verifyRunLog } = await import('@knolo/runlog');
  const answer = flags.answer
    ? await readFile(path.resolve(cwd, flags.answer), 'utf8')
    : undefined;
  const report = await verifyRunLog(path.resolve(cwd, positional[0]), {
    packs: flags.packs ? path.resolve(cwd, flags.packs) : undefined,
    receipts: flags.receipts ? path.resolve(cwd, flags.receipts) : undefined,
    lockfile: flags.lock ? path.resolve(cwd, flags.lock) : undefined,
    homeDir: options.homeDir ?? homedir(),
    answer,
    expectedRoot: flags['expect-root'],
    allowIncomplete: flags['allow-incomplete'] === true,
  });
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
  if (action !== 'redact') throw usageError(usageRun());
  const { positional, flags, pairs } = parseRedactFlags(args.slice(1));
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

function parseFlags(args, valued) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--json' || arg === '--allow-incomplete') {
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
