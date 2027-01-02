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
const UINT8_SET = Uint8Array.prototype.set;
const STRING_CHAR_CODE_AT = String.prototype.charCodeAt;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get as ((this: unknown) => ArrayBufferLike) | undefined;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get as ((this: unknown) => number) | undefined;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get as ((this: unknown) => number) | undefined;
const dataViewBufferGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get as ((this: unknown) => ArrayBufferLike) | undefined;
const dataViewByteOffsetGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteOffset'
)?.get as ((this: unknown) => number) | undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get as ((this: unknown) => number) | undefined;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get as ((this: unknown) => number) | undefined;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer === 'function'
    ? (Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get as ((this: unknown) => number) | undefined)
    : undefined;

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!sharedArrayBufferByteLengthGetter) return false;
  try {
    REFLECT_APPLY(sharedArrayBufferByteLengthGetter, value, []);
    return true;
  } catch {
    return false;
  }
}

function copyBytes(view: Uint8Array): Uint8Array {
  const out = new Uint8Array(view.byteLength);
  REFLECT_APPLY(UINT8_SET, out, [view]);
  return out;
}

function readViewBytes(
  input: unknown,
  bufferGetter: ((this: unknown) => ArrayBufferLike) | undefined,
  byteOffsetGetter: ((this: unknown) => number) | undefined,
  byteLengthGetter: ((this: unknown) => number) | undefined
): Uint8Array | undefined {
  if (!bufferGetter || !byteOffsetGetter || !byteLengthGetter) return undefined;
  let buffer: ArrayBufferLike;
  try {
    buffer = REFLECT_APPLY(bufferGetter, input, []);
  } catch {
    return undefined;
  }
  try {
    const byteOffset = REFLECT_APPLY(byteOffsetGetter, input, []);
    const byteLength = REFLECT_APPLY(byteLengthGetter, input, []);
    if (byteLength === 0) return new Uint8Array(0);
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    return isSharedArrayBuffer(buffer) ? copyBytes(view) : view;
  } catch {
    // A view backed by a detached or shrunk OOB ArrayBuffer decodes as empty in TextDecoder.
    return new Uint8Array(0);
  }
}

function toUtf8ByteView(input: unknown): Uint8Array {
  if (input === undefined) return new Uint8Array(0);
  const fromView =
    readViewBytes(
      input,
      typedArrayBufferGetter,
      typedArrayByteOffsetGetter,
      typedArrayByteLengthGetter
    ) ??
    readViewBytes(
      input,
      dataViewBufferGetter,
      dataViewByteOffsetGetter,
      dataViewByteLengthGetter
    );
  if (fromView) return fromView;
  if (arrayBufferByteLengthGetter) {
    try {
      const byteLength = REFLECT_APPLY(arrayBufferByteLengthGetter, input, []);
      return byteLength === 0
        ? new Uint8Array(0)
        : new Uint8Array(input as ArrayBuffer, 0, byteLength);
    } catch {
      // Not an ArrayBuffer instance.
    }
  }
  if (sharedArrayBufferByteLengthGetter) {
    try {
      const byteLength = REFLECT_APPLY(
        sharedArrayBufferByteLengthGetter,
        input,
        []
      );
      return byteLength === 0
        ? new Uint8Array(0)
        : copyBytes(new Uint8Array(input as SharedArrayBuffer, 0, byteLength));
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
  return String.fromCharCode(
    0xd800 + (offset >> 10),
    0xdc00 + (offset & 0x3ff)
  );
}

export function getTextDecoder(): TextDecoderLike {
  try {
    // eslint-disable-next-line no-new
    const td = new TextDecoder('utf-8', { ignoreBOM: true });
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
        // Template literal matches WHATWG USVString ToString coercion:
        // undefined -> "", objects invoke toString, and Symbol throws TypeError.
        const str = s === undefined ? '' : `${s}`;
        const out: number[] = [];
        for (let i = 0; i < str.length; i++) {
          let cp = REFLECT_APPLY(STRING_CHAR_CODE_AT, str, [i]);
          if (cp >= 0xd800 && cp <= 0xdfff) {
            const next =
              i + 1 < str.length
                ? REFLECT_APPLY(STRING_CHAR_CODE_AT, str, [i + 1])
                : 0;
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
            out.push(
              0xe0 | (cp >> 12),
              0x80 | ((cp >> 6) & 0x3f),
              0x80 | (cp & 0x3f)
            );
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
