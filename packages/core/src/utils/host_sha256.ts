type Sha256Hex = (input: Uint8Array) => string;

type NodeCrypto = {
  createHash(name: string): {
    update(input: Uint8Array): { digest(encoding: 'hex'): string };
  };
};

const EMPTY_DIGEST =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

/**
 * Returns the SHA-256 of the host, or undefined when it has none that works.
 * Node, Bun, and Deno have one in `node:crypto`. It is looked up at run time, so
 * browser and React Native bundles get no Node import.
 */
export function findHostSha256(): Sha256Hex | undefined {
  try {
    const host = globalThis as {
      process?: { getBuiltinModule?: (id: string) => NodeCrypto | undefined };
    };
    const crypto = host.process?.getBuiltinModule?.('node:crypto');
    if (!crypto) return undefined;
    const { createHash } = crypto;
    const hash: Sha256Hex = (input) =>
      createHash('sha256').update(input).digest('hex');
    return hash(new Uint8Array(0)) === EMPTY_DIGEST ? hash : undefined;
  } catch {
    return undefined;
  }
}
