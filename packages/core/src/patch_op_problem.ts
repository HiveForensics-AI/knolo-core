const PATCH_ERROR = /^(Invalid patch (operation|upsert)|Patch operation id)/;

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

/**
 * Runs the check of one patch operation. When the check refuses it, the error
 * also names the operation and the field. `name` is how the caller wrote it,
 * such as `ops[3]`. The operation is read again for that, so all of it is
 * guarded, and any other error is passed on as it is.
 */
export function withPatchOpReason<T>(
  op: unknown,
  name: string,
  check: () => T
): T {
  try {
    return check();
  } catch (error) {
    let message: string | undefined;
    try {
      const text = error instanceof Error ? error.message : '';
      const problem = PATCH_ERROR.test(text)
        ? patchOpProblem(op, text)
        : undefined;
      if (problem !== undefined) message = `${text} ${name}${problem}`;
    } catch {
      // The operation cannot be read again.
    }
    throw message === undefined ? error : new Error(message);
  }
}

/** What is wrong with an operation, in the order of the checks. */
function patchOpProblem(op: unknown, text: string): string | undefined {
  const plain = ' must be a plain object.';
  if (!isPlainRecord(op)) return plain;
  const opIdField = readOwn(op, 'id');
  if (!opIdField.ok) return undefined;
  const opId = opIdField.value;
  if (!isText(opId)) return '.id must be a string that is not blank.';
  const tsField = readOwn(op, 'ts');
  if (!tsField.ok) return undefined;
  if (typeof tsField.value !== 'number' || !Number.isFinite(tsField.value))
    return '.ts must be a finite number, such as Date.now().';
  const actorField = readOwn(op, 'actor');
  if (!actorField.ok) return undefined;
  if (!isText(actorField.value))
    return '.actor must be a string that is not blank.';
  const kindField = readOwn(op, 'op');
  if (!kindField.ok) return undefined;
  const kind = kindField.value;
  if (kind !== 'upsert' && kind !== 'remove')
    return '.op must be "upsert" or "remove".';
  if (kind === 'remove') return undefined;
  const docField = readOwn(op, 'doc');
  if (!docField.ok) return undefined;
  const doc = docField.value;
  if (!isPlainRecord(doc) || text.endsWith('expected upsert or remove.'))
    return '.doc must be a plain object with id and text.';
  const docIdField = readOwn(doc, 'id');
  if (!docIdField.ok) return undefined;
  const docId = docIdField.value;
  if (docId !== opId)
    return docId === undefined
      ? '.doc.id is missing.'
      : '.doc.id is not the same as the id of the operation.';
  const docTextField = readOwn(doc, 'text');
  if (!docTextField.ok) return undefined;
  if (!isText(docTextField.value))
    return '.doc.text must be a string that is not blank.';
  for (const key of ['heading', 'namespace']) {
    const field = readOwn(doc, key);
    if (!field.ok) return undefined;
    if (field.value !== undefined && typeof field.value !== 'string')
      return `.doc.${key} must be a string when it is there.`;
  }
  return undefined;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(
  target: object,
  key: PropertyKey
): { ok: true; has: boolean } | { ok: false } {
  try {
    return { ok: true, has: HAS_OWN.call(target, key) };
  } catch {
    return { ok: false };
  }
}

function readOwn(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  const own = hasOwnSafe(record, key);
  if (!own.ok) return { ok: false };
  if (!own.has) return { ok: true, value: undefined };
  try {
    return { ok: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function hasExoticBrand(value: object): boolean {
  const tag = hasOwnSafe(value, Symbol.toStringTag);
  if (!tag.ok || tag.has) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      /* not Map */
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      /* not Set */
    }
  }
  try {
    WEAK_MAP_HAS.call(value, SENTINEL_TARGET);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, SENTINEL_TARGET);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (isArraySafe(value)) return false;
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}
