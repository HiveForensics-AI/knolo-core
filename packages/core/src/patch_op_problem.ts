const PATCH_ERROR = /^(Invalid patch (operation|upsert)|Patch operation id)/;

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
  if (!isRecord(op)) return plain;
  // This text is for a value of another type, such as a Map or a class with
  // accessors. It has no own fields, so none of them is named.
  if (
    text === 'Invalid patch operation.' &&
    Object.getPrototypeOf(op) !== Object.prototype
  )
    return plain;
  if (!isText(own(op, 'id'))) return '.id must be a string that is not blank.';
  if (!Number.isFinite(own(op, 'ts')))
    return '.ts must be a finite number, such as Date.now().';
  if (!isText(own(op, 'actor')))
    return '.actor must be a string that is not blank.';
  const kind = own(op, 'op');
  if (kind !== 'upsert' && kind !== 'remove')
    return '.op must be "upsert" or "remove".';
  if (kind === 'remove') return undefined;
  const doc = own(op, 'doc');
  if (!isRecord(doc) || text.endsWith('expected upsert or remove.'))
    return '.doc must be a plain object with id and text.';
  if (own(doc, 'id') !== own(op, 'id'))
    return own(doc, 'id') === undefined
      ? '.doc.id is missing.'
      : '.doc.id is not the same as the id of the operation.';
  if (!isText(own(doc, 'text')))
    return '.doc.text must be a string that is not blank.';
  for (const key of ['heading', 'namespace']) {
    const value = own(doc, key);
    if (value !== undefined && typeof value !== 'string')
      return `.doc.${key} must be a string when it is there.`;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function own(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}
