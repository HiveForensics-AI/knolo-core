// src/utils/utf8.ts
// Small, dependency-free UTF-8 encoder/decoder that works in RN/Hermes.
// The fallbacks produce the same output as the WHATWG TextEncoder and a
// new TextDecoder('utf-8', { ignoreBOM: true }): lone surrogates and malformed
// bytes become U+FFFD. A leading byte order mark is kept, as before: callers
// such as the publish check compare re-encoded text with the original bytes.

export type TextDecoderLike = { decode: (u8: Uint8Array) => string };
export type TextEncoderLike = { encode: (s: string) => Uint8Array };

const REPLACEMENT = '\uFFFD';
const REFLECT_APPLY = Reflect.apply;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;

const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const DATA_VIEW_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'byteOffset'
)?.get;
const DATA_VIEW_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!SHARED_ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value as object, []);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function readViewBytes(
  input: unknown,
  bufferGetter: (() => unknown) | undefined,
  byteOffsetGetter: (() => unknown) | undefined,
  byteLengthGetter: (() => unknown) | undefined
): Uint8Array | undefined {
  if (!input || typeof input !== 'object' || !bufferGetter || !byteOffsetGetter || !byteLengthGetter) {
    return undefined;
  }
  let buffer: ArrayBufferLike;
  try {
    buffer = REFLECT_APPLY(bufferGetter, input, []) as ArrayBufferLike;
  } catch {
    return undefined;
  }
  if (isDetachedArrayBuffer(buffer)) {
    return new Uint8Array(0);
  }
  try {
    const byteOffset = REFLECT_APPLY(byteOffsetGetter, input, []) as number;
    const byteLength = REFLECT_APPLY(byteLengthGetter, input, []) as number;
    if (byteLength === 0) return new Uint8Array(0);
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    return isSharedArrayBuffer(buffer) ? view.slice() : view;
  } catch {
    return new Uint8Array(0);
  }
}

function toUtf8ByteView(input: unknown): Uint8Array {
  if (input === undefined) return new Uint8Array(0);
  const fromView =
    readViewBytes(
      input,
      TYPED_ARRAY_BUFFER,
      TYPED_ARRAY_BYTE_OFFSET,
      TYPED_ARRAY_BYTE_LENGTH
    ) ??
    readViewBytes(
      input,
      DATA_VIEW_BUFFER,
      DATA_VIEW_BYTE_OFFSET,
      DATA_VIEW_BYTE_LENGTH
    );
  if (fromView) return fromView;
  if (input && typeof input === 'object' && ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = REFLECT_APPLY(
        ARRAY_BUFFER_BYTE_LENGTH,
        input,
        []
      ) as number;
      if (isDetachedArrayBuffer(input as ArrayBuffer) || byteLength === 0) {
        return new Uint8Array(0);
      }
      return new Uint8Array(input as ArrayBuffer, 0, byteLength);
    } catch {
      // Not an ArrayBuffer instance.
    }
  }
  if (input && typeof input === 'object' && SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = REFLECT_APPLY(
        SHARED_ARRAY_BUFFER_BYTE_LENGTH,
        input,
        []
      ) as number;
      return byteLength === 0
        ? new Uint8Array(0)
        : new Uint8Array(input as SharedArrayBuffer, 0, byteLength).slice();
    } catch {
      // Not a SharedArrayBuffer instance.
    }
  }
  throw new TypeError(
    'The "input" argument must be an instance of SharedArrayBuffer, ArrayBuffer or ArrayBufferView.'
  );
}

function fromCodePoint(cp: number): string {
  if (cp < 0x10000) return String.fromCharCode(cp);
  const offset = cp - 0x10000;
  return String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
}

export function getTextDecoder(): TextDecoderLike {
  try {
    // eslint-disable-next-line no-new
    const td = new TextDecoder();
    return td;
  } catch {
    return {
      decode: (u8: Uint8Array) => {
        const bytes = toUtf8ByteView(u8);
        let out = '';
        let i = 0;
        while (i < bytes.length) {
          const a = bytes[i];
          if (a < 0x80) {
            out += String.fromCharCode(a);
            i++;
            continue;
          }
          let needed = 0;
          let cp = 0;
          let lower = 0x80;
          let upper = 0xbf;
          if (a >= 0xc2 && a <= 0xdf) {
            needed = 1;
            cp = a & 0x1f;
          } else if (a >= 0xe0 && a <= 0xef) {
            needed = 2;
            cp = a & 0x0f;
            if (a === 0xe0) lower = 0xa0;
            if (a === 0xed) upper = 0x9f;
          } else if (a >= 0xf0 && a <= 0xf4) {
            needed = 3;
            cp = a & 0x07;
            if (a === 0xf0) lower = 0x90;
            if (a === 0xf4) upper = 0x8f;
          } else {
            out += REPLACEMENT;
            i++;
            continue;
          }
          // Consume the longest valid prefix. On a bad or missing byte, emit
          // one U+FFFD for that prefix and read the bad byte again.
          let j = i + 1;
          let seen = 0;
          while (seen < needed && j < bytes.length) {
            const b = bytes[j];
            if (b < lower || b > upper) break;
            cp = (cp << 6) | (b & 0x3f);
            lower = 0x80;
            upper = 0xbf;
            j++;
            seen++;
          }
          out += seen === needed ? fromCodePoint(cp) : REPLACEMENT;
          i = j;
        }
        return out;
      },
    };
  }
}

export function getTextEncoder(): TextEncoderLike {
  try {
    // eslint-disable-next-line no-new
    const te = new TextEncoder();
    return te;
  } catch {
    return {
      encode: (s?: string) => {
        const text = s === undefined ? '' : String(s);
        const out: number[] = [];
        for (let i = 0; i < text.length; i++) {
          let cp = text.charCodeAt(i);
          if (cp >= 0xd800 && cp <= 0xdfff) {
            const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
            if (cp <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
              cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
              i++;
            } else {
              // A lone surrogate is not a Unicode scalar value.
              cp = 0xfffd;
            }
          }
          if (cp < 0x80) out.push(cp);
          else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
          else if (cp < 0x10000)
            out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
          else
            out.push(
              0xf0 | (cp >> 18),
              0x80 | ((cp >> 12) & 0x3f),
              0x80 | ((cp >> 6) & 0x3f),
              0x80 | (cp & 0x3f)
            );
        }
        return new Uint8Array(out);
      },
    };
  }
}
