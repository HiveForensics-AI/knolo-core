import {
  KNOLO_KITE_EVALUATE_DESCRIPTION,
  KNOLO_KITE_VERIFY_DESCRIPTION,
  KnoloPluginError,
  type KnoloKiteRequest,
  type KnoloOpenClawService,
} from '@knolo/tools';
import {
  type McpServer,
  type RegisteredTool,
} from '@modelcontextprotocol/server';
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

const nonBlankString = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, {
    message: 'Value must not be blank.',
  });

export function registerKiteTools(
  server: McpServer,
  options: {
    service: KnoloOpenClawService;
    agentId: string;
    sessionId?: string;
    prepare: () => Promise<void>;
  }
): RegisteredTool[] {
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
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a non-empty agentId.'
    );
  }
  const sessionId = ownField(options, 'sessionId');
  if (sessionId !== undefined && typeof sessionId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration sessionId must be a string when present.'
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

  const evaluate = server.registerTool(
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

  const verify = server.registerTool(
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
  return [evaluate, verify];
}
