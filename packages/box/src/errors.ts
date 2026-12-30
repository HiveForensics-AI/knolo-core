export type BoxErrorCode =
  'BOX_BUSY' | 'BOX_CONFIG' | 'BOX_EXPORT' | 'BOX_MCP_MISSING' | 'BOX_SECRET';

const BOX_ERROR_CODES = new Set<string>([
  'BOX_BUSY',
  'BOX_CONFIG',
  'BOX_EXPORT',
  'BOX_MCP_MISSING',
  'BOX_SECRET',
]);

const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;

function formatBoxErrorCode(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'symbol') return value.toString();
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  try {
    return REFLECT_APPLY(OBJ_TO_STRING, value, []);
  } catch {
    return '[object RevokedProxy]';
  }
}

function frozenDescriptor(
  value: unknown,
  enumerable: boolean
): PropertyDescriptor {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.enumerable = enumerable;
  desc.writable = false;
  desc.configurable = false;
  return desc;
}

export class BoxError extends Error {
  readonly code!: BoxErrorCode;

  constructor(code: BoxErrorCode, message: string, options?: ErrorOptions) {
    if (typeof code !== 'string' || !BOX_ERROR_CODES.has(code)) {
      throw new TypeError(`Invalid BoxError code: ${formatBoxErrorCode(code)}`);
    }
    if (typeof message !== 'string') {
      throw new TypeError('BoxError message must be a string.');
    }
    super(message, options);
    Object.defineProperty(this, 'code', frozenDescriptor(code, true));
    Object.defineProperty(this, 'name', frozenDescriptor('BoxError', false));
  }
}
