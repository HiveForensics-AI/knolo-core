/**
 * `mountPack()` returns a Promise. When its `await` is missing, the Promise has
 * none of the fields of a pack, so `listAgents` would find no agents and
 * `verifyReceipt` would fail with "Cannot read properties of undefined".
 */
export function refusePendingPack(pack: unknown): void {
  let pending = false;
  try {
    pending =
      typeof (pack as { then?: unknown } | null | undefined)?.then ===
      'function';
  } catch {
    // An object that cannot be read is refused or ignored by the caller.
  }
  if (pending) {
    throw new TypeError(
      'The pack is a Promise. Use "await mountPack(...)" first.'
    );
  }
}
