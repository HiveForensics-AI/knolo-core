type PromiseThen = typeof Promise.prototype.then;

function strictThen(): PromiseThen {
  const then = Promise.prototype.then;
  try {
    Reflect.apply(then, {}, [() => {}, () => {}]);
  } catch {
    return then;
  }
  return function (this: Promise<unknown>, ...args) {
    if (!(this instanceof Promise)) {
      throw new TypeError('Promise.prototype.then called on another object.');
    }
    return Reflect.apply(then, this, args);
  } as PromiseThen;
}

/**
 * `Promise.prototype.then` that throws for a value that is not a Promise.
 * The language requires that, and the plain-object checks rely on it. The
 * Promise of React Native is written in JavaScript and accepts any object.
 */
export const PROMISE_THEN = strictThen();
