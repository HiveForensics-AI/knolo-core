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
const JSON_HEADERS = {
  'cache-control': 'no-store',
  'content-type': 'application/json; charset=utf-8',
};

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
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
  let rawLoad: unknown;
  try {
    rawLoad = hasOwn(options, 'load') ? options.load : undefined;
  } catch {
    throw new Error('V5 Studio service requires an own load function.');
  }
  if (typeof rawLoad !== 'function') {
    throw new Error('V5 Studio service requires an own load function.');
  }
  const load = rawLoad as KnowledgeStudioServiceOptionsV1['load'];

  let rawPath: unknown;
  try {
    const hasOwnPath = hasOwn(options, 'path');
    if (!hasOwnPath && 'path' in options && options.path !== undefined) {
      throw new Error(
        'V5 Studio service path must be an absolute, normalized path.'
      );
    }
    rawPath = hasOwnPath ? options.path : undefined;
  } catch {
    throw new Error(
      'V5 Studio service path must be an absolute, normalized path.'
    );
  }
  const path = rawPath === undefined ? DEFAULT_STUDIO_PATH : rawPath;
  if (!isNormalizedAbsolutePath(path)) {
    throw new Error(
      'V5 Studio service path must be an absolute, normalized path.'
    );
  }

  let rawAuthorizeRead: unknown;
  try {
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
    rawAuthorizeRead = hasOwnAuthorizeRead ? options.authorizeRead : undefined;
  } catch {
    throw new Error(
      'V5 Studio service authorizeRead must be an own function when provided.'
    );
  }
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
    if (typeof rawMethod !== 'string' || rawMethod.trim().length === 0) {
      return json({ error: 'invalid_request_method' }, 400, 'GET');
    }
    const method = rawMethod.trim().toUpperCase();

    let rawUrl: unknown;
    try {
      rawUrl = (request as { url?: unknown }).url;
    } catch {
      return json({ error: 'invalid_request_url' }, 400, method);
    }
    if (typeof rawUrl !== 'string') {
      return json({ error: 'invalid_request_url' }, 400, method);
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return json({ error: 'invalid_request_url' }, 400, method);
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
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
        allowed =
          (await Reflect.apply(authorizeRead, options, [
            { method, url: rawUrl },
          ])) === true;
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
