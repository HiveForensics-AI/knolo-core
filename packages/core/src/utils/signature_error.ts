/**
 * The error for a host `verifySignature` that did not answer `true`. A
 * synchronous check cannot wait for a Promise, for example from WebCrypto, so it
 * refuses one. The message says so, because it looks like a wrong signature.
 */
export function signatureError(message: string, answer: unknown): Error {
  try {
    const { then } = answer as { then?: unknown };
    if (typeof then === 'function') {
      message +=
        ' verifySignature returned a Promise: use the Async version of this function.';
      // Nobody else waits for it, and a rejection must not end the process.
      const ignore = () => {};
      Promise.resolve(then.call(answer, ignore, ignore)).catch(ignore);
    }
  } catch {
    // An answer that cannot be read is still a refusal.
  }
  return new Error(message);
}
