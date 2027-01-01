const STACK_GETTER = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

/**
 * The `stack` getter of Error.prototype, for engines that have one there.
 * Firefox returns '' for an object that is not an Error, where getters such as
 * the one of Map size throw. This one throws too, so it can tell an Error from
 * a plain object.
 */
export const ERROR_STACK = STACK_GETTER
  ? function (this: unknown): unknown {
      const stack: unknown = STACK_GETTER.call(this);
      if (!stack) throw new TypeError('Not an Error.');
      return stack;
    }
  : undefined;
