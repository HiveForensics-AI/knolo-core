const TYPED_ARRAY_PROTO: object = Object.getPrototypeOf(Uint8Array.prototype);
const getter = (key: PropertyKey): (() => unknown) =>
  Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, key)!.get!;
const TAG = getter(Symbol.toStringTag);
const BUFFER = getter('buffer');
const BYTE_OFFSET = getter('byteOffset');
const BYTE_LENGTH = getter('byteLength');

/**
 * The bytes of a Uint8Array in a new array, or null for any other value and for
 * a detached array. It asks the internal slots, not `instanceof`, so an array of
 * another realm or without its prototype counts and an object that only looks
 * like one does not.
 */
export function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  try {
    if (TAG.call(value) !== 'Uint8Array') return null;
    // The constructor throws for the buffer of a detached array.
    const view = new Uint8Array(
      BUFFER.call(value) as ArrayBufferLike,
      BYTE_OFFSET.call(value) as number,
      BYTE_LENGTH.call(value) as number
    );
    const copy = new Uint8Array(view.length);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}
