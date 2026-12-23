import {
  KNOLO_KITE_EVALUATE_DESCRIPTION,
  KNOLO_KITE_VERIFY_DESCRIPTION,
  KnoloPluginError,
  type KnoloKiteRequest,
  type KnoloOpenClawService,
} from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { callerFrom, failure, success } from './tool-response.js';

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
      return true;
    }
    for (const key of Object.keys(current)) {
      stack.push((current as Record<string, unknown>)[key]);
    }
  }
  return false;
}

// Zod's z.record() silently skips own "__proto__" keys when building its output
// object, which would hide tampered fields from KITE validation and hashing.
const jsonObject = z.preprocess(
  (value, context) => {
    if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      hasOwnProtoKey(value)
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'KITE JSON objects must not contain an own __proto__ property.',
      });
      return z.NEVER;
    }
    return value;
  },
  z.record(z.string(), z.unknown())
);

function omitted(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

function kiteRequest(value: {
  mountId: string;
  contract: Record<string, unknown>;
  rules: Record<string, unknown>;
  completeness?: Record<string, unknown> | null;
  changes?: Record<string, unknown> | null;
  bounds?: Record<string, unknown> | null;
  graph?: Record<string, unknown> | null;
  question?: string | null;
  asOf?: string | null;
}): KnoloKiteRequest {
  return {
    mountId: value.mountId,
    contract: value.contract,
    rules: value.rules,
    ...(omitted(value.completeness)
      ? {}
      : { completeness: value.completeness }),
    ...(omitted(value.changes) ? {} : { changes: value.changes }),
    ...(omitted(value.bounds) ? {} : { bounds: value.bounds }),
    ...(omitted(value.graph) ? {} : { graph: value.graph }),
    ...(omitted(value.question) ? {} : { question: value.question }),
    ...(omitted(value.asOf) ? {} : { asOf: value.asOf }),
  };
}

function ownField(record: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}

const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f-\u009f]/;

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

const nonBlankString = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value.trim().length > 0 &&
      !CONTROL_CHAR_PATTERN.test(value) &&
      !hasLoneSurrogate(value),
    {
      message:
        'Value must be a non-blank string without control characters or lone surrogates.',
    }
  );

export function registerKiteTools(
  server: McpServer,
  options: {
    service: KnoloOpenClawService;
    agentId: string;
    sessionId?: string;
    prepare: () => Promise<void>;
  }
): void {
  if (
    !server ||
    typeof server !== 'object' ||
    typeof server.registerTool !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires an MCP server.'
    );
  }
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration options must be an object.'
    );
  }
  const service = ownField(options, 'service') as KnoloOpenClawService;
  if (
    !service ||
    typeof service !== 'object' ||
    typeof service.evaluateKite !== 'function' ||
    typeof service.verifyKite !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a valid service.'
    );
  }
  const agentId = ownField(options, 'agentId');
  if (
    typeof agentId !== 'string' ||
    !agentId.trim() ||
    CONTROL_CHAR_PATTERN.test(agentId) ||
    hasLoneSurrogate(agentId)
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a valid non-empty agentId.'
    );
  }
  const sessionId = ownField(options, 'sessionId');
  if (
    sessionId !== undefined &&
    (typeof sessionId !== 'string' ||
      CONTROL_CHAR_PATTERN.test(sessionId) ||
      hasLoneSurrogate(sessionId))
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration sessionId must be a valid string when present.'
    );
  }
  const prepare = ownField(options, 'prepare');
  if (typeof prepare !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a prepare function.'
    );
  }
  const fields = {
    mountId: nonBlankString,
    contract: jsonObject,
    rules: jsonObject,
    completeness: jsonObject.nullish(),
    changes: jsonObject.nullish(),
    bounds: jsonObject.nullish(),
    graph: jsonObject.nullish(),
    question: nonBlankString.nullish(),
    asOf: nonBlankString.nullish(),
  };

  server.registerTool(
    'knolo_kite_evaluate',
    {
      description: KNOLO_KITE_EVALUATE_DESCRIPTION,
      inputSchema: z.object(fields),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await (prepare as () => Promise<void>)();
        return success(
          await service.evaluateKite(
            kiteRequest(args),
            callerFrom(server, agentId, sessionId)
          )
        );
      } catch (error) {
        return failure(error);
      }
    }
  );

  server.registerTool(
    'knolo_kite_verify',
    {
      description: KNOLO_KITE_VERIFY_DESCRIPTION,
      inputSchema: z.object({ ...fields, certificate: jsonObject }),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await (prepare as () => Promise<void>)();
        return success(
          await service.verifyKite(
            { ...kiteRequest(args), certificate: args.certificate },
            callerFrom(server, agentId, sessionId)
          )
        );
      } catch (error) {
        return failure(error);
      }
    }
  );
}
