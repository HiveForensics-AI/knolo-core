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
  if (url !== url.trim() || /[\x00-\x1f\x7f]/.test(url)) {
    throw new Error('V5 exchange url must be https.');
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error('V5 exchange url must be https.');
  }
  if (
    target.protocol !== 'https:' ||
    !target.hostname ||
    target.username ||
    target.password
  ) {
    throw new Error('V5 exchange url must be https.');
  }
  const hostname = requestHostname(target.hostname);
  const ca = options.caPath ? readFileSync(options.caPath) : undefined;
  const requestOptions: RequestOptions = {
    protocol: target.protocol,
    hostname,
    port: target.port,
    path: `${target.pathname}${target.search}`,
    method: options.method,
    headers: {
      ...(options.body
        ? { 'content-length': String(options.body.length) }
        : {}),
      ...(options.range ? { range: options.range } : {}),
      ...options.headers,
    },
    ...(ca ? { ca } : {}),
    ...tlsServerName(hostname),
    agent: false,
  };
  return new Promise((resolve, reject) => {
    let settled = false;
    let limited = false;
    let responded = false;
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
      responded = true;
      readLimitedBody(response, KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1, () => {
        limited = true;
      }).then(
        (body) =>
          succeed({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body,
          }),
        (error: unknown) => {
          limited = true;
          fail(error instanceof Error ? error : new Error(String(error)));
          req.destroy();
        }
      );
    });
    req.on('error', (error) => {
      if (limited || responded) return;
      fail(error);
    });
    if (options.body) req.write(Buffer.from(options.body));
    req.end();
  });
}

export function readLimitedBody(
  response: IncomingMessage,
  limit = KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  onLimit?: () => void
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    return Promise.reject(
      new Error('V5 exchange response size limit is invalid.')
    );
  }
  const headers = response.headers;
  const contentLength =
    headers && Object.prototype.hasOwnProperty.call(headers, 'content-length')
      ? headers['content-length']
      : undefined;
  const bodyless = isBodylessResponse(response);
  let declared: number | undefined;
  if (contentLength !== undefined) {
    if (Array.isArray(contentLength) || !/^\d+$/.test(contentLength.trim())) {
      onLimit?.();
      destroyResponseQuietly(response);
      return Promise.reject(
        new Error('V5 exchange response content-length is malformed.')
      );
    }
    declared = Number(contentLength.trim());
    if (!Number.isSafeInteger(declared) || (!bodyless && declared > limit)) {
      onLimit?.();
      destroyResponseQuietly(response);
      return Promise.reject(
        new Error('V5 exchange response exceeds the size limit.')
      );
    }
  }
  if (response.readableAborted) {
    return Promise.reject(new Error('V5 exchange response was truncated.'));
  }
  if (response.readableEnded) {
    if (
      response.complete === false ||
      (!bodyless && declared !== undefined && declared > 0)
    ) {
      return Promise.reject(new Error('V5 exchange response was truncated.'));
    }
    return Promise.resolve(new Uint8Array());
  }
  if (response.destroyed) {
    return Promise.reject(new Error('V5 exchange response was truncated.'));
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const cleanup = () => {
      response.off('data', onData);
      response.off('end', onEnd);
      response.off('aborted', onAborted);
      response.off('close', onClose);
      response.off('error', onError);
    };
    const finish = (error?: Error, body?: Uint8Array) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) {
        chunks.length = 0;
        reject(error);
      } else {
        resolve(body ?? new Uint8Array());
      }
    };
    const onData = (chunk: Buffer | Uint8Array | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > limit) {
        onLimit?.();
        finish(new Error('V5 exchange response exceeds the size limit.'));
        destroyResponseQuietly(response);
        return;
      }
      chunks.push(buf);
    };
    const onEnd = () => {
      if (settled) return;
      if (
        response.complete === false ||
        (!bodyless && declared !== undefined && size !== declared)
      ) {
        finish(new Error('V5 exchange response was truncated.'));
        return;
      }
      finish(undefined, new Uint8Array(Buffer.concat(chunks)));
    };
    const onAborted = () => {
      finish(new Error('V5 exchange response was truncated.'));
    };
    const onClose = () => {
      if (!settled) {
        finish(new Error('V5 exchange response was truncated.'));
      }
    };
    const onError = (error: Error) => finish(error);
    response.on('data', onData);
    response.on('end', onEnd);
    response.on('aborted', onAborted);
    response.on('close', onClose);
    response.on('error', onError);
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
  if (isIP(hostname)) return {};
  return { servername: hostname };
}

function isBodylessResponse(response: IncomingMessage): boolean {
  const status = response.statusCode;
  const method = (
    response as IncomingMessage & { req?: { method?: string } }
  ).req?.method?.toUpperCase();
  return (
    method === 'HEAD' ||
    status === 204 ||
    status === 304 ||
    (typeof status === 'number' && status >= 100 && status < 200)
  );
}

function destroyResponseQuietly(response: IncomingMessage): void {
  if (
    typeof response.listenerCount === 'function' &&
    response.listenerCount('error') === 0
  ) {
    response.on('error', () => undefined);
  }
  response.destroy();
}

export function headerValue(
  headers: HttpResult['headers'],
  name: string
): string | undefined {
  const key = name.toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(headers, key)) return undefined;
  const value = headers[key];
  if (Array.isArray(value)) return value[0];
  return value;
}
