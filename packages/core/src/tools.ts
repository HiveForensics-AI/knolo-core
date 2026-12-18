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

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isToolCallV1(x: unknown): x is ToolCallV1 {
  if (!isPlainObject(x)) return false;
  return (
    hasOwn(x, 'type') &&
    hasOwn(x, 'callId') &&
    hasOwn(x, 'tool') &&
    hasOwn(x, 'args') &&
    x.type === 'tool_call' &&
    typeof x.callId === 'string' &&
    x.callId.trim().length > 0 &&
    typeof x.tool === 'string' &&
    x.tool.trim().length > 0 &&
    isPlainObject(x.args)
  );
}

export function isToolResultV1(x: unknown): x is ToolResultV1 {
  if (!isPlainObject(x)) return false;
  if (
    !hasOwn(x, 'type') ||
    !hasOwn(x, 'callId') ||
    !hasOwn(x, 'tool') ||
    !hasOwn(x, 'ok') ||
    x.type !== 'tool_result' ||
    typeof x.callId !== 'string' ||
    x.callId.trim().length === 0 ||
    typeof x.tool !== 'string' ||
    x.tool.trim().length === 0 ||
    typeof x.ok !== 'boolean'
  ) {
    return false;
  }

  if (x.ok) {
    return !hasOwn(x, 'error') || x.error === undefined;
  }

  if (!hasOwn(x, 'error') || !isPlainObject(x.error)) return false;
  if (
    !hasOwn(x.error, 'message') ||
    typeof x.error.message !== 'string' ||
    x.error.message.trim().length === 0
  ) {
    return false;
  }
  if (hasOwn(x.error, 'code') && x.error.code !== undefined) {
    if (typeof x.error.code !== 'string' || x.error.code.trim().length === 0) {
      return false;
    }
  }
  return true;
}
