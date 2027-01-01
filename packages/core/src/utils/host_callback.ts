/**
 * Keep the object a host callback came from as its `this`, after core copied
 * the callback out of it. The callback is touched only when core calls it.
 */
export function callOnHost(callback: unknown, host: object): unknown {
  return typeof callback === 'function'
    ? (...args: unknown[]) => Reflect.apply(callback, host, args)
    : callback;
}
