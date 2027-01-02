import { existsSync } from 'node:fs';
import path from 'node:path';
import { types as utilTypes } from 'node:util';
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
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};

function protoGetter(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

const EXTRA_BRAND_PROBES = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasBuiltinBrand(value) {
  try {
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isPromise(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isArrayBufferView(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainBody(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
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
    Object.is(maxUnits, -0) ||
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
  let jsonFn;
  try {
    if (
      !request ||
      (typeof request !== 'object' && typeof request !== 'function')
    ) {
      return Response.json(
        { error: 'Invalid request object' },
        { status: 400 }
      );
    }
    jsonFn = request.json;
  } catch {
    return Response.json({ error: 'Invalid request object' }, { status: 400 });
  }
  if (typeof jsonFn !== 'function') {
    return Response.json({ error: 'Invalid request object' }, { status: 400 });
  }
  let body;
  try {
    body = await REFLECT_APPLY(jsonFn, request, []);
  } catch {
    return Response.json(
      { error: 'Invalid JSON request body' },
      { status: 400 }
    );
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
  if (rawMessage.length > MAX_MESSAGE_CHARS) {
    return Response.json(
      {
        error: `message exceeds maximum length of ${MAX_MESSAGE_CHARS} characters`,
      },
      { status: 400 }
    );
  }
  if (rawMessage.includes('\0') || LONE_SURROGATE.test(rawMessage)) {
    return Response.json(
      {
        error: 'message contains invalid control characters or lone surrogates',
      },
      { status: 400 }
    );
  }
  const message = rawMessage.trim();
  if (!message) {
    return Response.json({ error: 'message is required' }, { status: 400 });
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
