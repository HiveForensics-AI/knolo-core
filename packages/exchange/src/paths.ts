import { homedir } from 'node:os';
import * as path from 'node:path';
import { hasOwnProp, isPlainRecord } from './record.js';

export const MAX_EXCHANGE_PATH_LENGTH = 4_096;

const SHA256 = /^[0-9a-f]{64}$/;
const OFFER_ID = /^sha256-[0-9a-f]{64}$/;
const PRE_TRIM_CTRL = /[\u0000-\u0008\u000A-\u001F\u007F]/;
const POST_TRIM_CTRL = /[\u0000-\u001F\u007F]/;
const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

const REFLECT_APPLY = Reflect.apply;
const REFLECT_GET_OWN_PROPERTY_DESCRIPTOR = Reflect.getOwnPropertyDescriptor;
const REGEXP_TEST = RegExp.prototype.test;
const STRING_TRIM = String.prototype.trim;

function testRegex(re: RegExp, value: string): boolean {
  return REFLECT_APPLY(REGEXP_TEST, re, [value]);
}

function requireBaseDir(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.length > MAX_EXCHANGE_PATH_LENGTH ||
    testRegex(PRE_TRIM_CTRL, value) ||
    testRegex(LONE_SURROGATE, value)
  ) {
    throw new Error(`Malformed V5 exchange ${label}.`);
  }
  const trimmed = REFLECT_APPLY(STRING_TRIM, value, []);
  if (trimmed.length === 0 || testRegex(POST_TRIM_CTRL, trimmed)) {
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
  home = homedir()
): string {
  if (env !== process.env && !isPlainRecord(env)) {
    throw new Error('Malformed V5 exchange env.');
  }
  let desc: PropertyDescriptor | undefined;
  try {
    desc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(env, 'KNOLO_HOME');
  } catch {
    throw new Error('Malformed V5 exchange KNOLO_HOME.');
  }
  if (desc !== undefined) {
    if (
      !desc.enumerable ||
      hasOwnProp(desc, 'get') ||
      hasOwnProp(desc, 'set')
    ) {
      throw new Error('Malformed V5 exchange KNOLO_HOME.');
    }
    const configured = desc.value;
    if (configured !== undefined) {
      if (
        typeof configured !== 'string' ||
        configured.length > MAX_EXCHANGE_PATH_LENGTH ||
        testRegex(PRE_TRIM_CTRL, configured) ||
        testRegex(LONE_SURROGATE, configured)
      ) {
        throw new Error('Malformed V5 exchange KNOLO_HOME.');
      }
      const trimmed = REFLECT_APPLY(STRING_TRIM, configured, []);
      if (trimmed.length > 0) {
        if (testRegex(POST_TRIM_CTRL, trimmed)) {
          throw new Error('Malformed V5 exchange KNOLO_HOME.');
        }
        const resolved = path.resolve(trimmed);
        if (resolved.length > MAX_EXCHANGE_PATH_LENGTH) {
          throw new Error('Malformed V5 exchange KNOLO_HOME.');
        }
        return resolved;
      }
    }
  }
  const fallback = path.join(requireBaseDir(home, 'home directory'), '.knolo');
  if (fallback.length > MAX_EXCHANGE_PATH_LENGTH) {
    throw new Error('Malformed V5 exchange home directory.');
  }
  return fallback;
}

/** Same layout as the CLI cache. This module never writes knolo.lock.json. */
export function contentCachePath(home: string, sha256: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof sha256 !== 'string' || !testRegex(SHA256, sha256)) {
    throw new Error('Malformed V5 exchange sha256.');
  }
  return path.join(validHome, 'cache', 'sha256', `${sha256}.knolo`);
}

export function receiptPath(home: string, receiptId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof receiptId !== 'string' || !testRegex(OFFER_ID, receiptId)) {
    throw new Error('Malformed V5 exchange receipt id.');
  }
  return path.join(validHome, 'exchange', 'receipts', `${receiptId}.cbor`);
}

export function partialPath(home: string, offerId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof offerId !== 'string' || !testRegex(OFFER_ID, offerId)) {
    throw new Error('Malformed V5 exchange offer id.');
  }
  return path.join(validHome, 'exchange', 'partial', `${offerId}.part`);
}

export function offerClaimPath(home: string, offerId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof offerId !== 'string' || !testRegex(OFFER_ID, offerId)) {
    throw new Error('Malformed V5 exchange offer id.');
  }
  return path.join(validHome, 'exchange', 'claims', offerId);
}

export function endpointPath(store: string): string {
  return path.join(requireBaseDir(store, 'store directory'), 'endpoint.json');
}
