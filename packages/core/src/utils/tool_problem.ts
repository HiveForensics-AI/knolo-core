const TEXT = 'must be a string that is not blank.';

/** The value of an own field. The callers pass copies, so no getter runs. */
function own(record: object, name: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, name)
    ? (record as Record<string, unknown>)[name]
    : undefined;
}

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === '';
}

/** Why `isToolCallV1` refused this copy of a tool call. */
export function toolCallProblem(call: object | null): string {
  if (!call) return 'It must be a plain object.';
  if (own(call, 'type') !== 'tool_call') return 'type must be "tool_call".';
  if (isBlank(own(call, 'callId'))) return `callId ${TEXT}`;
  if (isBlank(own(call, 'tool'))) return `tool ${TEXT}`;
  // Many model APIs give the arguments as a JSON text.
  if (typeof own(call, 'args') === 'string')
    return 'args must be a plain object, not a string. Parse the JSON of the model first.';
  return 'args must be a plain object.';
}

/** Why a copy of a tool result was refused, or does not belong to the call. */
export function toolResultProblem(
  result: object | null,
  call: { callId: string; tool: string }
): string {
  if (!result)
    return 'It must be an object with type, callId, tool, ok and output.';
  if (own(result, 'type') !== 'tool_result')
    return 'type must be "tool_result".';
  if (own(result, 'callId') !== call.callId)
    return 'callId must be the callId of the call.';
  if (own(result, 'tool') !== call.tool)
    return 'tool must be the tool of the call.';
  const ok = own(result, 'ok');
  if (typeof ok !== 'boolean') return 'ok must be true or false.';
  return ok
    ? 'error must be left out when ok is true.'
    : 'error must be a plain object with a message when ok is false, not an Error. Its code is optional, but must be a string that is not blank.';
}
