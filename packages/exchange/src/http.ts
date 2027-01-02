import type { IncomingMessage } from 'node:http';
import { constants as fsConstants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { request as httpsRequest } from 'node:https';
import type { RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { types as utilTypes } from 'node:util';
import { KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 } from '@knolo/core';

export type HttpResult = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Uint8Array;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HEADER_VALUE_CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f]/;
const MAX_CA_BYTES = 1024 * 1024;
const READ_CHUNK_BYTES = 65_536;
const OPEN_NOFOLLOW_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY |
  (fsConstants.O_NONBLOCK ?? 0) |
  (fsConstants.O_NOFOLLOW ?? 0);

const OBJECT_TO_STRING = Object.prototype.toString;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

function hasExoticBrand(value: object): boolean {
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isPromise(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isArrayBufferView(value) ||
      utilTypes.isBoxedPrimitive(value)
    ) {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainObjectSafe(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || isArraySafe(value)) return false;
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnSafe(
  target: object,
  key: PropertyKey
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!HAS_OWN.call(target, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (target as Record<PropertyKey, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

async function readRegularCaNoFollow(caPath: string): Promise<Buffer> {
  const linkInfo = await lstat(caPath);
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) {
    throw new Error('V5 exchange caPath must be a regular file.');
  }
  if (linkInfo.size > MAX_CA_BYTES) {
    throw new Error('V5 exchange caPath exceeds size limit.');
  }
  let handle;
  try {
    handle = await open(caPath, OPEN_NOFOLLOW_NONBLOCK_RDONLY);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? (error as { code?: string }).code
        : undefined;
    if (code === 'ELOOP' || code === 'EISDIR') {
      throw new Error('V5 exchange caPath must be a regular file.');
    }
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error('V5 exchange caPath must be a regular file.');
    }
    if (
      linkInfo.ino !== 0 &&
      info.ino !== 0 &&
      (info.dev !== linkInfo.dev || info.ino !== linkInfo.ino)
    ) {
      throw new Error('V5 exchange caPath must be a regular file.');
    }
    if (info.size > MAX_CA_BYTES) {
      throw new Error('V5 exchange caPath exceeds size limit.');
    }
    const scratchSize = Math.min(READ_CHUNK_BYTES, MAX_CA_BYTES + 1);
    const scratch = new Uint8Array(scratchSize);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const want = Math.min(scratchSize, MAX_CA_BYTES - total + 1);
      const { bytesRead } = await handle.read(scratch, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_CA_BYTES) {
        throw new Error('V5 exchange caPath exceeds size limit.');
      }
      const owned = new Uint8Array(bytesRead);
      owned.set(scratch.subarray(0, bytesRead));
      chunks.push(owned);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
  } finally {
    await handle.close();
  }
}

function normalizeRequestHeaders(
  rawHeaders: unknown,
  body: Uint8Array | undefined,
  range: string | undefined
): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (rawHeaders !== undefined) {
    if (!isPlainObjectSafe(rawHeaders)) {
      throw new Error('V5 exchange request headers must be an object.');
    }
    let keys: string[];
    try {
      keys = Object.keys(rawHeaders);
    } catch {
      throw new Error('V5 exchange request headers must be an object.');
    }
    for (const key of keys) {
      if (!HEADER_NAME.test(key)) {
        throw new Error('V5 exchange request header name is invalid.');
      }
      const lower = key.toLowerCase();
      if (
        lower === 'content-length' ||
        lower === 'transfer-encoding' ||
        lower === 'host'
      ) {
        throw new Error(
          `V5 exchange request header "${lower}" cannot be overridden.`
        );
      }
      if (lower === 'range' && range !== undefined) {
        throw new Error(
          'V5 exchange request header "range" conflicts with range option.'
        );
      }
      if (HAS_OWN.call(normalized, lower)) {
        throw new Error('V5 exchange request headers contain duplicate keys.');
      }
      const entry = readOwnSafe(rawHeaders, key);
      if (
        !entry.ok ||
        !entry.present ||
        typeof entry.value !== 'string' ||
        HEADER_VALUE_CONTROL.test(entry.value)
      ) {
        throw new Error('V5 exchange request header value is invalid.');
      }
      Object.defineProperty(normalized, lower, {
        value: entry.value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }
  if (body !== undefined) {
    Object.defineProperty(normalized, 'content-length', {
      value: String(body.length),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  if (range !== undefined) {
    Object.defineProperty(normalized, 'range', {
      value: range,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return normalized;
}

export async function httpsJson(
  url: string,
  options: {
    method: string;
    body?: Uint8Array;
    headers?: Record<string, string>;
    caPath?: string;
    range?: string;
  }
): Promise<HttpResult> {
  if (typeof url !== 'string' || !url || /[\u0000-\u001f\u007f\s#]/.test(url)) {
    throw new Error('V5 exchange URL must be a valid https URL.');
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error('V5 exchange URL must be a valid https URL.');
  }
  const schemeEnd = url.indexOf('://');
  const rest = schemeEnd >= 0 ? url.slice(schemeEnd + 3) : '';
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd === -1 ? rest : rest.slice(0, authorityEnd);
  if (
    target.protocol !== 'https:' ||
    !target.hostname ||
    target.username ||
    target.password ||
    target.hash ||
    authority.includes('@')
  ) {
    throw new Error(
      'V5 exchange URL must use https without embedded credentials.'
    );
  }
  if (!isPlainObjectSafe(options)) {
    throw new Error('V5 exchange request options must be an object.');
  }
  const methodField = readOwnSafe(options, 'method');
  const bodyField = readOwnSafe(options, 'body');
  const headersField = readOwnSafe(options, 'headers');
  const caPathField = readOwnSafe(options, 'caPath');
  const rangeField = readOwnSafe(options, 'range');
  if (
    !methodField.ok ||
    !bodyField.ok ||
    !headersField.ok ||
    !caPathField.ok ||
    !rangeField.ok
  ) {
    throw new Error('V5 exchange request options must be an object.');
  }
  const method = methodField.value;
  if (typeof method !== 'string' || !HEADER_NAME.test(method)) {
    throw new Error('V5 exchange request method is invalid.');
  }
  const body = bodyField.value;
  if (body !== undefined && !(body instanceof Uint8Array)) {
    throw new Error('V5 exchange request body must be a Uint8Array.');
  }
  const caPath = caPathField.value;
  if (
    caPath !== undefined &&
    (typeof caPath !== 'string' || !caPath.trim() || caPath.includes('\0'))
  ) {
    throw new Error('V5 exchange caPath must be a non-empty string.');
  }
  const range = rangeField.value;
  if (
    range !== undefined &&
    (typeof range !== 'string' || /[\r\n\0]/.test(range))
  ) {
    throw new Error('V5 exchange range header is invalid.');
  }
  const headers = normalizeRequestHeaders(headersField.value, body, range);
  const hostname = requestHostname(target.hostname);
  const ca = caPath ? await readRegularCaNoFollow(caPath) : undefined;
  const requestOptions: RequestOptions = {
    protocol: target.protocol,
    hostname,
    port: target.port,
    path: `${target.pathname}${target.search}`,
    method,
    headers,
    ...(ca ? { ca } : {}),
    ...tlsServerName(hostname),
    agent: false,
  };
  return new Promise((resolve, reject) => {
    let settled = false;
    let limited = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const succeed = (result: HttpResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const req = httpsRequest(requestOptions, (response) => {
      readLimitedBody(response, KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1, () => {
        limited = true;
      }).then(
        (responseBody) =>
          succeed({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: responseBody,
          }),
        (error: unknown) => {
          limited = true;
          fail(error instanceof Error ? error : new Error(String(error)));
          req.destroy();
        }
      );
    });
    req.on('error', (error) => {
      if (limited) return;
      fail(error);
    });
    if (body) req.write(Buffer.from(body));
    req.end();
  });
}

export function readLimitedBody(
  response: IncomingMessage,
  limit = KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  onLimit?: () => void
): Promise<Uint8Array> {
  let validResponse = false;
  try {
    validResponse = Boolean(response && typeof response.on === 'function');
  } catch {
    validResponse = false;
  }
  if (!validResponse) {
    return Promise.reject(new Error('V5 exchange response stream is invalid.'));
  }
  if (
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    Object.is(limit, -0) ||
    limit < 1
  ) {
    return Promise.reject(
      new Error(
        'V5 exchange response size limit must be a positive safe integer.'
      )
    );
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (error?: Error, body?: Uint8Array) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(body ?? new Uint8Array());
    };
    response.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf =
        typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      size += buf.length;
      if (size > limit) {
        try {
          if (typeof onLimit === 'function') {
            onLimit();
          }
        } catch {
          // Ensure limit rejection and stream teardown always run.
        } finally {
          finish(new Error('V5 exchange response exceeds the size limit.'));
          if (typeof response.destroy === 'function') {
            try {
              response.destroy();
            } catch {
              // Ignore teardown error after rejecting.
            }
          }
        }
        return;
      }
      chunks.push(buf);
    });
    response.on('end', () => {
      finish(undefined, new Uint8Array(Buffer.concat(chunks)));
    });
    response.on('aborted', () => {
      finish(new Error('V5 exchange response stream was aborted.'));
    });
    response.on('close', () => {
      if (!response.complete) {
        finish(new Error('V5 exchange response stream closed unexpectedly.'));
      }
    });
    response.on('error', (error: Error) => finish(error));
  });
}

export function requestHostname(hostname: string): string {
  if (typeof hostname !== 'string') return '';
  return hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;
}

export function tlsServerName(
  hostname: string
): { servername: string } | Record<string, never> {
  if (typeof hostname !== 'string') return {};
  const stripped = requestHostname(hostname.trim());
  if (!stripped || isIP(stripped)) return {};
  return { servername: stripped };
}

export function headerValue(
  headers: HttpResult['headers'],
  name: string
): string | undefined {
  if (
    !headers ||
    typeof headers !== 'object' ||
    isArraySafe(headers) ||
    typeof name !== 'string'
  ) {
    return undefined;
  }
  const key = name.toLowerCase();
  const exact = readOwnSafe(headers, key);
  if (!exact.ok) return undefined;
  let value: unknown;
  if (exact.present) {
    value = exact.value;
  } else {
    let keys: string[];
    try {
      keys = Object.keys(headers);
    } catch {
      return undefined;
    }
    let matched = false;
    for (const candidate of keys) {
      if (candidate.toLowerCase() === key) {
        const found = readOwnSafe(headers, candidate);
        if (!found.ok) return undefined;
        value = found.value;
        matched = true;
        break;
      }
    }
    if (!matched) return undefined;
  }
  if (isArraySafe(value)) {
    const first = readOwnSafe(value, 0);
    if (!first.ok || !first.present || typeof first.value !== 'string') {
      return undefined;
    }
    return first.value;
  }
  return typeof value === 'string' ? value : undefined;
}
