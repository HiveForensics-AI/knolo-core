import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

import { canonicalJson } from './encode.js';
import { verifyRunLog } from './verify.js';
import {
  RUNLOG_CHECKPOINTS_FILE,
  RUNLOG_FILE,
  RUNLOG_SECRETS_FILE,
  type RunLogSecretV1,
} from './types.js';
import { RUNLOG_REDACTIONS_FILE } from './verify.js';

export async function redactRunLog(input: {
  source: string;
  out: string;
  fields: Array<{ seq: number; field: string }>;
  removeLocal?: boolean;
}): Promise<{ runRoot: string; redacted: number }> {
  const source = path.resolve(input.source);
  const out = path.resolve(input.out);
  if (source === out) {
    throw new Error('Run log redaction refuses to overwrite the source.');
  }
  if (await exists(out)) {
    throw new Error(
      'Run log redaction refuses to overwrite an existing export.'
    );
  }
  if (!input.fields.length) {
    throw new Error('Run log redaction needs at least one field.');
  }
  const report = await verifyRunLog(source, { requireLinkedEvidence: false });
  if (!report.ok) {
    throw new Error(report.message);
  }
  const secrets = await readSecrets(source);
  const existing = await readRedactions(source);
  const nextSecrets: RunLogSecretV1[] = [];
  const nextRedactions = [...existing];
  for (const field of input.fields) {
    const key = `${field.seq}:${field.field}`;
    const found = secrets.find(
      (secret) => secret.seq === field.seq && secret.field === field.field
    );
    if (!found) {
      throw new Error(
        `Run log field ${field.field} at seq ${field.seq} was not found.`
      );
    }
    if (
      nextRedactions.some(
        (item) => item.seq === field.seq && item.field === field.field
      )
    ) {
      throw new Error(
        `Run log field ${field.field} at seq ${field.seq} is already redacted.`
      );
    }
    nextRedactions.push({ seq: field.seq, field: field.field });
    void key;
  }
  const remove = new Set(
    input.fields.map((field) => `${field.seq}:${field.field}`)
  );
  for (const secret of secrets) {
    if (!remove.has(`${secret.seq}:${secret.field}`)) nextSecrets.push(secret);
  }
  await mkdir(out, { recursive: true, mode: 0o700 });
  await writeFile(
    path.join(out, RUNLOG_FILE),
    await readFile(path.join(source, RUNLOG_FILE)),
    { mode: 0o600 }
  );
  await writeFile(
    path.join(out, RUNLOG_SECRETS_FILE),
    nextSecrets.map((secret) => canonicalJson(secret)).join('\n') +
      (nextSecrets.length ? '\n' : ''),
    { mode: 0o600 }
  );
  try {
    await writeFile(
      path.join(out, RUNLOG_CHECKPOINTS_FILE),
      await readFile(path.join(source, RUNLOG_CHECKPOINTS_FILE)),
      { mode: 0o600 }
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await writeFile(
    path.join(out, RUNLOG_REDACTIONS_FILE),
    nextRedactions
      .sort(
        (left, right) =>
          left.seq - right.seq || left.field.localeCompare(right.field)
      )
      .map((item) => canonicalJson(item))
      .join('\n') + '\n',
    { mode: 0o600 }
  );
  const exported = await verifyRunLog(out, { requireLinkedEvidence: false });
  if (!exported.ok) {
    await rm(out, { recursive: true, force: true });
    throw new Error(exported.message);
  }
  if (input.removeLocal) {
    await writeFile(
      path.join(source, RUNLOG_SECRETS_FILE),
      nextSecrets.map((secret) => canonicalJson(secret)).join('\n') +
        (nextSecrets.length ? '\n' : ''),
      { mode: 0o600 }
    );
  }
  return { runRoot: exported.runRoot, redacted: exported.redactions };
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function readSecrets(dir: string): Promise<RunLogSecretV1[]> {
  const text = await readFile(path.join(dir, RUNLOG_SECRETS_FILE), 'utf8');
  if (!text) return [];
  return text
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RunLogSecretV1);
}

async function readRedactions(
  dir: string
): Promise<Array<{ seq: number; field: string }>> {
  try {
    const text = await readFile(path.join(dir, RUNLOG_REDACTIONS_FILE), 'utf8');
    if (!text.trim()) return [];
    return text
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { seq: number; field: string });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
