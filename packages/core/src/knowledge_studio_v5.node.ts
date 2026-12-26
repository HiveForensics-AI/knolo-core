import {
  inspectKnowledgeStudioManagementV5,
  type KnowledgeStudioManagementInputV1,
  type KnowledgeStudioManagementV1,
} from './knowledge_studio_v5.js';

export type KnowledgeStudioServiceRequestV1 = {
  method: string;
  url: string;
};

export type KnowledgeStudioServiceOptionsV1 = {
  load: () =>
    | KnowledgeStudioManagementInputV1
    | Promise<KnowledgeStudioManagementInputV1>;
  authorizeRead?: (
    request: KnowledgeStudioServiceRequestV1
  ) => boolean | Promise<boolean>;
  path?: string;
};

export type KnowledgeStudioServiceV1 = {
  snapshot(): Promise<KnowledgeStudioManagementV1>;
  handle(request: Request): Promise<Response>;
};

const DEFAULT_STUDIO_PATH = '/studio/v5';
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const HTTP_METHOD_TOKEN_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const JSON_HEADERS = {
  'cache-control': 'no-store',
  'content-type': 'application/json; charset=utf-8',
};

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(
      FINALIZATION_REGISTRY_UNREGISTER,
      value,
      FINALIZATION_REGISTRY_PROBE
    )
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (isExoticBuiltinObject(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Create the host-facing, read-only V5 Studio service.
 *
 * The service deliberately exposes no mutation route. A host may still put
 * its own authorization and audit policy in front of reads through
 * `authorizeRead`; any future write surface must be added by a separate,
 * explicitly authorized host adapter rather than inferred from this service.
 */
function isNormalizedAbsolutePath(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.endsWith('/') ||
    value.includes('//') ||
    value.includes('\\') ||
    value.includes('%') ||
    CONTROL_CHAR_RE.test(value)
  ) {
    return false;
  }
  try {
    const parsed = new URL(`https://studio.invalid${value}`);
    return (
      parsed.origin === 'https://studio.invalid' &&
      parsed.pathname === value &&
      parsed.search === '' &&
      parsed.hash === ''
    );
  } catch {
    return false;
  }
}

export function createKnowledgeStudioServiceV5(
  options: KnowledgeStudioServiceOptionsV1
): KnowledgeStudioServiceV1 {
  if (!isPlainRecord(options)) {
    throw new Error('V5 Studio service options must be a plain object.');
  }
  const rawLoad = hasOwn(options, 'load') ? options.load : undefined;
  if (typeof rawLoad !== 'function') {
    throw new Error('V5 Studio service requires an own load function.');
  }
  const load = rawLoad as KnowledgeStudioServiceOptionsV1['load'];

  const hasOwnPath = hasOwn(options, 'path');
  if (!hasOwnPath && 'path' in options && options.path !== undefined) {
    throw new Error(
      'V5 Studio service path must be an absolute, normalized path.'
    );
  }
  const rawPath = hasOwnPath ? options.path : undefined;
  const path = rawPath === undefined ? DEFAULT_STUDIO_PATH : rawPath;
  if (!isNormalizedAbsolutePath(path)) {
    throw new Error(
      'V5 Studio service path must be an absolute, normalized path.'
    );
  }

  const hasOwnAuthorizeRead = hasOwn(options, 'authorizeRead');
  if (
    !hasOwnAuthorizeRead &&
    'authorizeRead' in options &&
    options.authorizeRead !== undefined
  ) {
    throw new Error(
      'V5 Studio service authorizeRead must be an own function when provided.'
    );
  }
  const rawAuthorizeRead = hasOwnAuthorizeRead
    ? options.authorizeRead
    : undefined;
  if (
    rawAuthorizeRead !== undefined &&
    typeof rawAuthorizeRead !== 'function'
  ) {
    throw new Error(
      'V5 Studio service authorizeRead must be a function when provided.'
    );
  }
  const authorizeRead = rawAuthorizeRead as
    KnowledgeStudioServiceOptionsV1['authorizeRead'] | undefined;

  const snapshot = async (): Promise<KnowledgeStudioManagementV1> =>
    inspectKnowledgeStudioManagementV5(await load());

  const json = (
    body: unknown,
    status: number,
    method: string,
    extraHeaders: Record<string, string> = {}
  ) =>
    new Response(method === 'HEAD' ? null : JSON.stringify(body), {
      status,
      headers: { ...JSON_HEADERS, ...extraHeaders },
    });

  const handle = async (request: Request): Promise<Response> => {
    if (!request || typeof request !== 'object') {
      return json({ error: 'invalid_request' }, 400, 'GET');
    }

    let rawMethod: unknown;
    try {
      rawMethod = (request as { method?: unknown }).method;
    } catch {
      return json({ error: 'invalid_request_method' }, 400, 'GET');
    }
    if (typeof rawMethod !== 'string') {
      return json({ error: 'invalid_request_method' }, 400, 'GET');
    }
    const method = rawMethod.trim().toUpperCase();
    if (!method || !HTTP_METHOD_TOKEN_RE.test(method)) {
      return json({ error: 'invalid_request_method' }, 400, 'GET');
    }

    let rawUrl: unknown;
    try {
      rawUrl = (request as { url?: unknown }).url;
    } catch {
      return json({ error: 'invalid_request_url' }, 400, method);
    }
    if (
      typeof rawUrl !== 'string' ||
      rawUrl.trim() !== rawUrl ||
      CONTROL_CHAR_RE.test(rawUrl)
    ) {
      return json({ error: 'invalid_request_url' }, 400, method);
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return json({ error: 'invalid_request_url' }, 400, method);
    }
    if (
      (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') ||
      parsedUrl.username !== '' ||
      parsedUrl.password !== ''
    ) {
      return json({ error: 'invalid_request_url' }, 400, method);
    }

    if (parsedUrl.pathname !== path) {
      return json({ error: 'not_found' }, 404, method);
    }
    if (method !== 'GET' && method !== 'HEAD') {
      return json({ error: 'studio_management_is_read_only' }, 405, method, {
        allow: 'GET, HEAD',
      });
    }

    if (authorizeRead) {
      let allowed = false;
      try {
        allowed = (await authorizeRead({ method, url: rawUrl })) === true;
      } catch {
        allowed = false;
      }
      if (!allowed) {
        return json({ error: 'studio_read_not_authorized' }, 403, method);
      }
    }

    try {
      const body = JSON.stringify(await snapshot());
      return new Response(method === 'HEAD' ? null : body, {
        status: 200,
        headers: { ...JSON_HEADERS, allow: 'GET, HEAD' },
      });
    } catch {
      return json({ error: 'studio_snapshot_unavailable' }, 503, method);
    }
  };

  return { snapshot, handle };
}
