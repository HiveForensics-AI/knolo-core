const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

function readOwnCause(
  options: unknown
): { hasCause: true; value: unknown } | { hasCause: false } {
  if (
    options === null ||
    (typeof options !== 'object' && typeof options !== 'function')
  ) {
    return { hasCause: false };
  }
  try {
    const desc = Object.getOwnPropertyDescriptor(options, 'cause');
    if (!desc) return { hasCause: false };
    if (hasOwn.call(desc, 'value')) {
      return { hasCause: true, value: desc.value };
    }
    if (hasOwn.call(desc, 'get') && typeof desc.get === 'function') {
      return { hasCause: true, value: reflectApply(desc.get, options, []) };
    }
    return { hasCause: true, value: undefined };
  } catch {
    return { hasCause: false };
  }
}

function defineCause(target: Error, value: unknown): void {
  // Null-prototype descriptor prevents Object.prototype.get/set pollution
  // from turning this data descriptor into an invalid mixed descriptor.
  const descriptor: PropertyDescriptor = Object.create(null);
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = false;
  descriptor.configurable = true;
  Object.defineProperty(target, 'cause', descriptor);
}

export class BoxError extends Error {
  constructor(
    readonly code:
      | 'BOX_BUSY'
      | 'BOX_CONFIG'
      | 'BOX_EXPORT'
      | 'BOX_MCP_MISSING'
      | 'BOX_SECRET',
    message: string,
    options?: ErrorOptions
  ) {
    super(message);
    this.name = 'BoxError';
    const ownCause = readOwnCause(options);
    if (ownCause.hasCause) {
      // Match the descriptor defined by standard Error(message, { cause }).
      defineCause(this, ownCause.value);
    }
  }
}
