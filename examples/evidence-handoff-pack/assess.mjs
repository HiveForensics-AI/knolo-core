import { createHash } from 'node:crypto';

const HEX = /^[a-f0-9]{64}$/;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const MAX_ITEMS = 64;

function matches(pattern, value) {
  // `$` can match before a final newline. Require the entire value.
  return typeof value === 'string' && pattern.exec(value)?.[0] === value;
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function timestamp(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

function relativeFile(value) {
  return (
    typeof value === 'string' &&
    value.length <= 160 &&
    matches(/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/, value) &&
    value.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

function manifestValid(value) {
  if (
    !record(value) ||
    value.version !== 1 ||
    !matches(ID, value.caseId) ||
    value.algorithm !== 'sha256' ||
    typeof value.scope !== 'string' ||
    !value.scope.trim() ||
    typeof value.limitations !== 'string' ||
    !value.limitations.trim() ||
    !Array.isArray(value.items) ||
    !value.items.length ||
    value.items.length > MAX_ITEMS
  )
    return false;
  const ids = new Set();
  const paths = new Set();
  for (const item of value.items) {
    if (
      !record(item) ||
      !matches(ID, item.id) ||
      !relativeFile(item.path) ||
      !Number.isSafeInteger(item.bytes) ||
      item.bytes < 0 ||
      !matches(HEX, item.sha256) ||
      !matches(ID, item.initialCustodian) ||
      !timestamp(item.collectedAt) ||
      ids.has(item.id) ||
      paths.has(item.path.toLowerCase())
    )
      return false;
    ids.add(item.id);
    paths.add(item.path.toLowerCase());
  }
  return true;
}

/** A bounded, synthetic handoff exercise, not a forensic acquisition tool. */
export function assessHandoff({
  manifestBytes,
  expectedManifestSha256,
  files,
  custody,
  receiver,
} = {}) {
  const issues = [];
  const checks = {
    manifestPin: 'not-run',
    inventory: 'not-run',
    byteIntegrity: 'not-run',
    custody: 'not-run',
  };
  const issue = (code, itemId) =>
    issues.push({ code, ...(itemId ? { itemId } : {}) });
  const report = () => ({
    version: 1,
    status: issues.length ? 'HOLD' : 'READY_FOR_REVIEW',
    checks,
    issues,
    originAuthenticated: false,
    claimTruthEstablished: false,
  });
  if (
    !(manifestBytes instanceof Uint8Array) ||
    manifestBytes.length > 65_536 ||
    !matches(HEX, expectedManifestSha256) ||
    sha256(manifestBytes) !== expectedManifestSha256
  ) {
    checks.manifestPin = 'fail';
    issue('MANIFEST_PIN_MISMATCH');
    return report();
  }
  checks.manifestPin = 'pass';
  let manifest;
  try {
    manifest = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)
    );
  } catch {
    issue('INVALID_MANIFEST');
    return report();
  }
  if (!manifestValid(manifest)) {
    issue('INVALID_MANIFEST');
    return report();
  }
  if (
    !(files instanceof Map) ||
    files.size > MAX_ITEMS * 2 ||
    [...files].some(
      ([name, bytes]) => !relativeFile(name) || !(bytes instanceof Uint8Array)
    )
  ) {
    checks.inventory = 'fail';
    issue('INVALID_FILE_SET');
    return report();
  }
  checks.inventory = 'pass';
  checks.byteIntegrity = 'pass';
  const items = new Map(manifest.items.map((item) => [item.id, item]));
  const paths = new Set(manifest.items.map((item) => item.path));
  for (const item of manifest.items) {
    const bytes = files.get(item.path);
    if (!bytes) {
      checks.inventory = 'fail';
      checks.byteIntegrity = 'fail';
      issue('MISSING_FILE', item.id);
    } else {
      if (bytes.length !== item.bytes) {
        checks.byteIntegrity = 'fail';
        issue('BYTE_LENGTH_MISMATCH', item.id);
      }
      if (sha256(bytes) !== item.sha256) {
        checks.byteIntegrity = 'fail';
        issue('DIGEST_MISMATCH', item.id);
      }
    }
  }
  if ([...files.keys()].some((name) => !paths.has(name))) {
    checks.inventory = 'fail';
    issue('UNEXPECTED_FILE');
  }
  if (
    !record(custody) ||
    custody.version !== 1 ||
    custody.caseId !== manifest.caseId ||
    !matches(ID, receiver) ||
    !Array.isArray(custody.events) ||
    custody.events.length > MAX_ITEMS * 4
  ) {
    checks.custody = 'fail';
    issue('INVALID_CUSTODY_RECORD');
    return report();
  }
  checks.custody = 'pass';
  const holders = new Map(
    manifest.items.map((item) => [item.id, item.initialCustodian])
  );
  const times = new Map(
    manifest.items.map((item) => [item.id, item.collectedAt])
  );
  const transferred = new Set();
  const custodyIssue = (code, id) => {
    checks.custody = 'fail';
    issue(code, id);
  };
  for (const [index, event] of custody.events.entries()) {
    if (
      !record(event) ||
      event.sequence !== index + 1 ||
      typeof event.itemId !== 'string' ||
      !items.has(event.itemId) ||
      !matches(ID, event.from) ||
      !matches(ID, event.to) ||
      event.from === event.to ||
      !timestamp(event.at) ||
      typeof event.purpose !== 'string' ||
      !event.purpose.trim() ||
      event.purpose.length > 200 ||
      !matches(HEX, event.receivedSha256)
    ) {
      custodyIssue('INVALID_CUSTODY_EVENT');
      continue;
    }
    const id = event.itemId;
    if (event.from !== holders.get(id)) custodyIssue('CUSTODY_GAP', id);
    if (event.at < times.get(id)) custodyIssue('CUSTODY_TIME_ORDER', id);
    if (event.receivedSha256 !== items.get(id).sha256)
      custodyIssue('CUSTODY_DIGEST_MISMATCH', id);
    holders.set(id, event.to);
    times.set(id, event.at);
    transferred.add(id);
  }
  for (const item of manifest.items) {
    if (!transferred.has(item.id) || holders.get(item.id) !== receiver) {
      custodyIssue('INCOMPLETE_HANDOFF', item.id);
    }
  }
  return report();
}
