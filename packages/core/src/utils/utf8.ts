// src/utils/utf8.ts
// Small, dependency-free UTF-8 encoder/decoder that works in RN/Hermes.
// The fallbacks produce the same output as the WHATWG TextEncoder and a
// new TextDecoder('utf-8', { ignoreBOM: true }): lone surrogates and malformed
// bytes become U+FFFD. A leading byte order mark is kept, as before: callers
// such as the publish check compare re-encoded text with the original bytes.

export type TextDecoderLike = { decode: (u8: Uint8Array) => string };
export type TextEncoderLike = { encode: (s: string) => Uint8Array };

const REPLACEMENT = '\uFFFD';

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
    ? (Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get as ((this: unknown) => number) | undefined)
    : undefined;

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!sharedArrayBufferByteLengthGetter) return false;
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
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
    buffer = bufferGetter.call(input);
  } catch {
    return undefined;
  }
  try {
    const byteOffset = byteOffsetGetter.call(input);
    const byteLength = byteLengthGetter.call(input);
    if (byteLength === 0) return new Uint8Array(0);
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    return isSharedArrayBuffer(buffer) ? view.slice() : view;
  } catch {
    // A view backed by a detached ArrayBuffer decodes as empty in TextDecoder.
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
      const byteLength = arrayBufferByteLengthGetter.call(input);
      return byteLength === 0
        ? new Uint8Array(0)
        : new Uint8Array(input as ArrayBuffer, 0, byteLength);
    } catch {
      // Not an ArrayBuffer instance.
    }
  }
  if (sharedArrayBufferByteLengthGetter) {
    try {
      const byteLength = sharedArrayBufferByteLengthGetter.call(input);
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

/** Like getTextDecoder(), but malformed bytes throw instead of becoming U+FFFD. */
export function getStrictTextDecoder(ignoreBOM = false): TextDecoderLike {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM });
  } catch {
    // Some React Native polyfills have a TextDecoder that rejects `fatal`.
    const decoder = getTextDecoder();
    const encoder = getTextEncoder();
    return {
      decode: (bytes: Uint8Array) => {
        // The leading "a" stops the decoder from dropping a byte order mark.
        const prefixed = new Uint8Array(bytes.length + 1);
        prefixed[0] = 0x61;
        prefixed.set(bytes, 1);
        const text = decoder.decode(prefixed);
        const encoded = encoder.encode(text);
        if (
          encoded.length !== prefixed.length ||
          encoded.some((byte, i) => byte !== prefixed[i])
        ) {
          throw new TypeError('The encoded data was not valid UTF-8.');
        }
        return text.slice(!ignoreBOM && text[1] === '\uFEFF' ? 2 : 1);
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
      encode: (s: string) => {
        const str = s === undefined ? '' : String(s);
        const out: number[] = [];
        for (let i = 0; i < str.length; i++) {
          let cp = str.charCodeAt(i);
          if (cp >= 0xd800 && cp <= 0xdfff) {
            const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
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
