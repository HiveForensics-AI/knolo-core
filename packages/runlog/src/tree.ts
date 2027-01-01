import { readFile } from 'node:fs/promises';
import * as path from 'node:path';

import type { Digest } from '@knolo/core';

import { RUNLOG_FILE, type RunLogEntryV1 } from './types.js';
import {
  verifyRunLog,
  type RunVerifyReportV1,
  type VerifyRunLogOptionsV1,
} from './verify.js';

export async function verifyRunTree(
  rootLog: string,
  opts: {
    resolveRun: (runId: string) => Promise<string | null>;
    journal?: string;
    packs?: VerifyRunLogOptionsV1['packs'];
    receipts?: VerifyRunLogOptionsV1['receipts'];
    lockfile?: string;
    homeDir?: string;
  }
): Promise<RunVerifyReportV1> {
  const seen = new Set<string>();
  return walk(rootLog, opts, seen, null);
}

async function walk(
  log: string,
  opts: {
    resolveRun: (runId: string) => Promise<string | null>;
    journal?: string;
    packs?: VerifyRunLogOptionsV1['packs'];
    receipts?: VerifyRunLogOptionsV1['receipts'];
    lockfile?: string;
    homeDir?: string;
  },
  seen: Set<string>,
  expectedParent: string | null
): Promise<RunVerifyReportV1> {
  const report = await verifyRunLog(log, {
    packs: opts.packs,
    receipts: opts.receipts,
    lockfile: opts.lockfile,
    homeDir: opts.homeDir,
    journal: opts.journal,
  });
  if (!report.ok) return report;
  if (seen.has(report.runId)) {
    return {
      ok: false,
      seq: null,
      code: 'CYCLE',
      message: 'Run tree contains a cycle.',
    };
  }
  seen.add(report.runId);
  const entries = await readEntries(log);
  const started = entries[0];
  if (expectedParent) {
    if (started.data.parentRunId !== expectedParent) {
      return {
        ok: false,
        seq: 0,
        code: 'PARENT',
        message: 'Child run parent id does not match.',
      };
    }
  }
  const children = new Map<string, Digest>();
  for (const entry of entries) {
    if (entry.kind === 'child.started') {
      children.set(String(entry.data.childRunId), '' as Digest);
    }
    if (entry.kind === 'child.completed') {
      const childRunId = String(entry.data.childRunId);
      if (!children.has(childRunId)) {
        return {
          ok: false,
          seq: entry.seq,
          code: 'CHILD',
          message: 'Child result has no matching start.',
        };
      }
      children.set(childRunId, String(entry.data.childRunRoot) as Digest);
    }
  }
  for (const [childRunId, childRoot] of children) {
    if (!childRoot) {
      return {
        ok: false,
        seq: null,
        code: 'CHILD',
        message: 'Child run is missing a completion root.',
      };
    }
    const childLog = await opts.resolveRun(childRunId);
    if (!childLog) {
      return {
        ok: false,
        seq: null,
        code: 'CHILD_MISSING',
        message: 'Referenced child run was not found.',
      };
    }
    const childReport = await walk(childLog, opts, seen, report.runId);
    if (!childReport.ok) return childReport;
    if (childReport.runRoot !== childRoot) {
      return {
        ok: false,
        seq: null,
        code: 'CHILD_ROOT',
        message: 'Child run root does not match.',
      };
    }
  }
  return report;
}

async function readEntries(log: string): Promise<RunLogEntryV1[]> {
  const resolved = path.resolve(log);
  const file =
    path.basename(resolved) === RUNLOG_FILE
      ? resolved
      : path.join(resolved, RUNLOG_FILE);
  return (await readFile(file, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RunLogEntryV1);
}
