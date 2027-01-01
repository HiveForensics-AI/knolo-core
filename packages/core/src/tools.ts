export type ToolId = string;

export interface ToolCallV1 {
  type: 'tool_call';
  callId: string;
  tool: ToolId;
  args: Record<string, unknown>;
}

export interface ToolResultErrorV1 {
  message: string;
  code?: string;
  details?: unknown;
}

export interface ToolResultV1 {
  type: 'tool_result';
  callId: string;
  tool: ToolId;
  ok: boolean;
  output?: unknown;
  error?: ToolResultErrorV1;
}

export interface ToolSpecV1 {
  id: ToolId;
  description?: string;
  jsonSchema?: unknown;
}

function readOwn(
  value: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  if (!Object.prototype.hasOwnProperty.call(value, key)) {
    return { ok: true, present: false, value: undefined };
  }
  try {
    return {
      ok: true,
      present: true,
      value: (value as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isToolCallV1(x: unknown): x is ToolCallV1 {
  if (!isPlainObject(x)) return false;
  const typeField = readOwn(x, 'type');
  const callIdField = readOwn(x, 'callId');
  const toolField = readOwn(x, 'tool');
  const argsField = readOwn(x, 'args');
  if (
    !typeField.ok ||
    !callIdField.ok ||
    !toolField.ok ||
    !argsField.ok ||
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !argsField.present
  ) {
    return false;
  }
  return (
    typeField.value === 'tool_call' &&
    typeof callIdField.value === 'string' &&
    callIdField.value.trim().length > 0 &&
    typeof toolField.value === 'string' &&
    toolField.value.trim().length > 0 &&
    isPlainObject(argsField.value)
  );
}

export function isToolResultV1(x: unknown): x is ToolResultV1 {
  if (!isPlainObject(x)) return false;
  const typeField = readOwn(x, 'type');
  const callIdField = readOwn(x, 'callId');
  const toolField = readOwn(x, 'tool');
  const okField = readOwn(x, 'ok');
  if (
    !typeField.ok ||
    !callIdField.ok ||
    !toolField.ok ||
    !okField.ok ||
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !okField.present ||
    typeField.value !== 'tool_result' ||
    typeof callIdField.value !== 'string' ||
    callIdField.value.trim().length === 0 ||
    typeof toolField.value !== 'string' ||
    toolField.value.trim().length === 0 ||
    typeof okField.value !== 'boolean'
  ) {
    return false;
  }

  const errorField = readOwn(x, 'error');
  if (!errorField.ok) return false;
  if (okField.value) {
    return !errorField.present || errorField.value === undefined;
  }

  if (!errorField.present || !isPlainObject(errorField.value)) return false;
  const messageField = readOwn(errorField.value, 'message');
  if (
    !messageField.ok ||
    !messageField.present ||
    typeof messageField.value !== 'string' ||
    messageField.value.trim().length === 0
  ) {
    return false;
  }
  const codeField = readOwn(errorField.value, 'code');
  if (!codeField.ok) return false;
  if (codeField.present && codeField.value !== undefined) {
    if (
      typeof codeField.value !== 'string' ||
      codeField.value.trim().length === 0
    ) {
      return false;
    }
  }
  return true;
}
