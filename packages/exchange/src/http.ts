import type { IncomingMessage } from 'node:http';
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import type { RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 } from '@knolo/core';

export type HttpResult = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Uint8Array;
};

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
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
  const target = new URL(url);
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
  if (!isPlainObjectRecord(options)) {
    throw new Error('V5 exchange request options must be an object.');
  }
  const method = hasOwn(options, 'method') ? options.method : undefined;
  if (
    typeof method !== 'string' ||
    !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(method)
  ) {
    throw new Error('V5 exchange request method is invalid.');
  }
  const body = hasOwn(options, 'body') ? options.body : undefined;
  if (body !== undefined && !(body instanceof Uint8Array)) {
    throw new Error('V5 exchange request body must be a Uint8Array.');
  }
  const rawHeaders = hasOwn(options, 'headers') ? options.headers : undefined;
  if (rawHeaders !== undefined && !isPlainObjectRecord(rawHeaders)) {
    throw new Error('V5 exchange request headers must be an object.');
  }
  const caPath = hasOwn(options, 'caPath') ? options.caPath : undefined;
  if (
    caPath !== undefined &&
    (typeof caPath !== 'string' || !caPath.trim() || caPath.includes('\0'))
  ) {
    throw new Error('V5 exchange caPath must be a non-empty string.');
  }
  const range = hasOwn(options, 'range') ? options.range : undefined;
  if (
    range !== undefined &&
    (typeof range !== 'string' || /[\r\n\0]/.test(range))
  ) {
    throw new Error('V5 exchange range header is invalid.');
  }
  const hostname = requestHostname(target.hostname);
  const ca = caPath ? readFileSync(caPath) : undefined;
  const requestOptions: RequestOptions = {
    protocol: target.protocol,
    hostname,
    port: target.port,
    path: `${target.pathname}${target.search}`,
    method,
    headers: {
      ...(body ? { 'content-length': String(body.length) } : {}),
      ...(range ? { range } : {}),
      ...(rawHeaders ?? {}),
    },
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
  if (!response || typeof response.on !== 'function') {
    return Promise.reject(new Error('V5 exchange response stream is invalid.'));
  }
  if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1) {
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
        onLimit?.();
        finish(new Error('V5 exchange response exceeds the size limit.'));
        if (typeof response.destroy === 'function') response.destroy();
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
    Array.isArray(headers) ||
    typeof name !== 'string'
  ) {
    return undefined;
  }
  const key = name.toLowerCase();
  if (!hasOwn(headers, key)) return undefined;
  const value = headers[key];
  if (Array.isArray(value)) return value[0];
  return value;
}
