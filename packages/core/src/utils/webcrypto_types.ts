/**
 * WebCrypto types for the public declarations. The global names `SubtleCrypto`
 * and `CryptoKey` exist only with the DOM library, while the global `crypto`
 * is also declared by `@types/node`. So the types are read from `crypto`.
 */
export type SubtleCrypto = typeof globalThis extends {
  crypto: { subtle: infer Subtle };
}
  ? Subtle
  : object;

export type CryptoKey = SubtleCrypto extends {
  sign(algorithm: never, key: infer Key, data: never): unknown;
}
  ? Key
  : object;
