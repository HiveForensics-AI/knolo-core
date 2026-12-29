// A bare JSContext has no Web TextDecoder. Core needs both strict CBOR
// decoding and ordinary text decoding. Only UTF-8, one buffer at a time.
globalThis.TextDecoder ??= class {
  constructor(label = 'utf-8', { fatal = false, ignoreBOM = false } = {}) {
    if (label !== 'utf-8') throw new TypeError('Expected UTF-8.');
    this.fatal = fatal;
    this.ignoreBOM = ignoreBOM;
  }
  decode(input) {
    const bytes = ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
    const text = globalThis.decodeUTF8(bytes.toBase64(), this.fatal);
    if (typeof text !== 'string') throw new TypeError('Invalid UTF-8.');
    return this.ignoreBOM ? text : text.replace(/^\uFEFF/, '');
  }
};
