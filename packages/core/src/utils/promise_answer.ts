const promiseThen = Promise.prototype.then;

/**
 * Whether a host function answered with a Promise or another object with a
 * `then` method.
 *
 * TypeScript accepts an async function where a type says `=> void`, but a
 * synchronous caller goes on before the work of that function is done, so it
 * refuses such an answer. Nobody else waits for a refused Promise: its rejection
 * is ignored here and cannot end the process. The `then` and `catch` of the
 * answer are not called, because the query of a database client starts only with
 * this call, also when its class extends Promise (postgres.js). The built-in
 * `then` starts nothing, and it knows a Promise of another realm.
 */
export function isPromiseAnswer(answer: unknown): boolean {
  try {
    const then = (answer as { then?: unknown } | null | undefined)?.then;
    if (typeof then !== 'function') return false;
  } catch {
    return false;
  }
  try {
    promiseThen.call(answer as Promise<unknown>, undefined, () => {});
  } catch {
    // Not a built-in Promise: there is no rejection that could be ignored.
  }
  return true;
}
