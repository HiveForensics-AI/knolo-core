import { existsSync } from 'node:fs';
import path from 'node:path';
import { query } from '@knolo/core';
import { mountPack } from '@knolo/core/node';

const MAX_MESSAGE_CHARS = 4096;
const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function hasBuiltinBrand(value) {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [SENTINEL_OBJ]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [SENTINEL_OBJ]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {}
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {}
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {}
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  return false;
}

function isPlainBody(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

export function truncateSnippet(text, maxUnits = 220) {
  if (typeof text !== 'string') return '';
  if (
    typeof maxUnits !== 'number' ||
    !Number.isSafeInteger(maxUnits) ||
    maxUnits < 1
  ) {
    return '';
  }
  const normalized = text.replace(/\s+/g, ' ');
  if (normalized.length <= maxUnits) {
    return normalized;
  }
  const last = normalized.charCodeAt(maxUnits - 1);
  const next = normalized.charCodeAt(maxUnits);
  const end =
    last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff
      ? maxUnits - 1
      : maxUnits;
  return normalized.slice(0, end);
}

export async function POST(request) {
  if (!request || typeof request.json !== 'function') {
    return Response.json({ error: 'Invalid request object' }, { status: 400 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }
  if (!isPlainBody(body)) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  let rawMessage;
  try {
    rawMessage = REFLECT_APPLY(HAS_OWN, body, ['message'])
      ? body.message
      : undefined;
  } catch {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  if (typeof rawMessage !== 'string') {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  if (rawMessage.includes('\0') || LONE_SURROGATE.test(rawMessage)) {
    return Response.json(
      { error: 'message contains invalid control characters or lone surrogates' },
      { status: 400 }
    );
  }
  const message = rawMessage.trim();
  if (!message) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return Response.json(
      { error: `message exceeds maximum length of ${MAX_MESSAGE_CHARS} characters` },
      { status: 400 }
    );
  }

  const packPath = path.resolve(process.cwd(), 'dist/knowledge.knolo');
  if (!existsSync(packPath)) {
    return Response.json(
      {
        error:
          'Knowledge pack not found at dist/knowledge.knolo. Run "npm run knolo:build" and retry.',
      },
      { status: 400 }
    );
  }

  let kb;
  let hits;
  try {
    kb = await mountPack({ src: packPath });
    hits = query(kb, message, { topK: 4 }).map((hit) => ({
      title: kb.headings?.[hit.blockId] || hit.source || `Block ${hit.blockId}`,
      path: kb.docIds?.[hit.blockId] || hit.source,
      score: hit.score,
      snippet: truncateSnippet(hit.text, 220),
    }));
  } catch {
    return Response.json(
      { error: 'Failed to mount or query dist/knowledge.knolo' },
      { status: 500 }
    );
  }

  const answer =
    hits.length > 0
      ? `Based on your docs, here are the most relevant passages:\n\n${hits
          .map((hit, index) => `${index + 1}. ${hit.snippet}`)
          .join('\n')}`
      : 'I could not find relevant passages in /docs yet. Add docs and rebuild the pack.';

  return Response.json({ answer, hits });
}
