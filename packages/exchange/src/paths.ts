import { homedir } from 'node:os';
import * as path from 'node:path';

const SHA256 = /^[0-9a-f]{64}$/;
const OFFER_ID = /^sha256-[0-9a-f]{64}$/;
const PRE_TRIM_CTRL = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F]/;
const POST_TRIM_CTRL = /[\u0000-\u001F\u007F-\u009F]/;
const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

function isEnvRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
  if (
    value instanceof Date ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof RegExp ||
    value instanceof Error ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  ) {
    return false;
  }
  return true;
}

function requireBaseDir(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    PRE_TRIM_CTRL.test(value) ||
    LONE_SURROGATE.test(value)
  ) {
    throw new Error(`Malformed V5 exchange ${label}.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || POST_TRIM_CTRL.test(trimmed)) {
    throw new Error(`Malformed V5 exchange ${label}.`);
  }
  // Return the trimmed directory: padding was already rejected as blank
  // when it leaves nothing, and a padded valid directory must not turn
  // into a space-prefixed relative path (the same class knoloHome fixes
  // for KNOLO_HOME by resolving the trimmed value).
  return trimmed;
}

export function knoloHome(
  env: NodeJS.ProcessEnv = process.env,
  home?: string
): string {
  let validEnv = false;
  try {
    validEnv = isEnvRecord(env);
  } catch {
    throw new Error('Malformed V5 exchange env.');
  }
  if (!validEnv) {
    throw new Error('Malformed V5 exchange env.');
  }
  let configured: unknown;
  try {
    configured = Object.prototype.hasOwnProperty.call(env, 'KNOLO_HOME')
      ? env.KNOLO_HOME
      : undefined;
  } catch {
    throw new Error('Malformed V5 exchange KNOLO_HOME.');
  }
  if (configured !== undefined) {
    if (
      typeof configured !== 'string' ||
      PRE_TRIM_CTRL.test(configured) ||
      LONE_SURROGATE.test(configured)
    ) {
      throw new Error('Malformed V5 exchange KNOLO_HOME.');
    }
    const trimmed = configured.trim();
    if (trimmed.length > 0) {
      if (POST_TRIM_CTRL.test(trimmed)) {
        throw new Error('Malformed V5 exchange KNOLO_HOME.');
      }
      return path.resolve(trimmed);
    }
  }
  const fallbackHome = home === undefined ? homedir() : home;
  return path.join(requireBaseDir(fallbackHome, 'home directory'), '.knolo');
}

/** Same layout as the CLI cache. This module never writes knolo.lock.json. */
export function contentCachePath(home: string, sha256: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) {
    throw new Error('Malformed V5 exchange sha256.');
  }
  return path.join(validHome, 'cache', 'sha256', `${sha256}.knolo`);
}

export function receiptPath(home: string, receiptId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof receiptId !== 'string' || !OFFER_ID.test(receiptId)) {
    throw new Error('Malformed V5 exchange receipt id.');
  }
  return path.join(validHome, 'exchange', 'receipts', `${receiptId}.cbor`);
}

export function partialPath(home: string, offerId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof offerId !== 'string' || !OFFER_ID.test(offerId)) {
    throw new Error('Malformed V5 exchange offer id.');
  }
  return path.join(validHome, 'exchange', 'partial', `${offerId}.part`);
}

export function offerClaimPath(home: string, offerId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof offerId !== 'string' || !OFFER_ID.test(offerId)) {
    throw new Error('Malformed V5 exchange offer id.');
  }
  return path.join(validHome, 'exchange', 'claims', offerId);
}

export function endpointPath(store: string): string {
  return path.join(requireBaseDir(store, 'store directory'), 'endpoint.json');
}
