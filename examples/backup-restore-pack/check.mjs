import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

const digestPattern = /^[a-f0-9]{64}$/;

function timestamp(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
  ) {
    throw new Error(`${label} must be a canonical UTC timestamp`);
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) {
    throw new Error(`${label} must be a valid UTC timestamp`);
  }
  return parsed;
}

export function checkRestoreEvidence(input) {
  if (
    !input ||
    typeof input !== 'object' ||
    !Array.isArray(input.chain) ||
    input.chain.length === 0
  ) {
    throw new Error('chain must be a non-empty array');
  }
  const now = timestamp(input.now, 'now');
  for (const key of ['maxBackupAgeMs', 'maxDrillAgeMs']) {
    if (!Number.isSafeInteger(input[key]) || input[key] < 0) {
      throw new Error(`${key} must be a non-negative safe integer`);
    }
  }
  const ids = new Set();
  let previous;
  for (const [index, backup] of input.chain.entries()) {
    if (
      !backup ||
      typeof backup !== 'object' ||
      typeof backup.id !== 'string' ||
      !backup.id.trim() ||
      ids.has(backup.id) ||
      typeof backup.sha256 !== 'string' ||
      !digestPattern.test(backup.sha256)
    ) {
      throw new Error(`invalid backup at index ${index}`);
    }
    const captured = timestamp(backup.capturedAt, `chain[${index}].capturedAt`);
    if (captured > now) throw new Error('backup capture time is in the future');
    if (index === 0) {
      if (backup.type !== 'full' || backup.parentId !== null)
        throw new Error('chain must start with a full backup');
    } else if (
      backup.type !== 'incremental' ||
      backup.parentId !== previous.id ||
      captured < previous.captured
    ) {
      throw new Error('incremental chain is not continuous');
    }
    ids.add(backup.id);
    previous = { id: backup.id, sha256: backup.sha256, captured };
  }
  const drill = input.drill;
  if (
    !drill ||
    typeof drill !== 'object' ||
    typeof drill.success !== 'boolean'
  ) {
    throw new Error('drill must contain a boolean success');
  }
  const completed = timestamp(drill.completedAt, 'drill.completedAt');
  if (completed > now || completed < previous.captured)
    throw new Error('drill completion time is outside the valid range');
  const findings = [];
  if (now - previous.captured > input.maxBackupAgeMs)
    findings.push('backup-stale');
  if (now - completed > input.maxDrillAgeMs) findings.push('drill-stale');
  if (!drill.success) findings.push('drill-failed');
  if (drill.backupId !== previous.id || drill.sha256 !== previous.sha256)
    findings.push('drill-target-mismatch');
  return { ok: findings.length === 0, target: previous.id, findings };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (process.argv.length !== 3)
      throw new Error('usage: node check.mjs evidence.json');
    const result = checkRestoreEvidence(
      JSON.parse(readFileSync(process.argv[2], 'utf8'))
    );
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
