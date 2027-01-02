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

const SAFE_KEY = /^[A-Za-z_$][A-Za-z0-9_$-]{0,63}$/;
const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/;
const ANSI_ESCAPE = /\x1b\[[0-9;]*[A-Za-z]/g;

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isAccessibleObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || isArraySafe(value)) return false;
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function safeProp(target: object, key: string): unknown {
  try {
    return (target as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (isArraySafe(value)) return 'array';
  return typeof value;
}

function formatPathSegment(
  parent: string,
  key: string,
  isArray: boolean
): string {
  if (isArray && ARRAY_INDEX.test(key)) {
    return `${parent}[${key}]`;
  }
  if (SAFE_KEY.test(key)) {
    return parent ? `${parent}.${key}` : key;
  }
  const cleaned = key
    .replace(ANSI_ESCAPE, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .trim();
  const shown =
    cleaned.length === 0
      ? '(unprintable)'
      : cleaned.length > 48
        ? `${cleaned.slice(0, 48)}...`
        : cleaned;
  return `${parent}[${JSON.stringify(shown)}]`;
}

function findOwnProtoPath(root: unknown): string | null {
  const stack: Array<{ value: unknown; path: string }> = [
    { value: root, path: '' },
  ];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const entry = stack.pop();
    if (!entry) continue;
    const { value: current, path } = entry;
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    let isArray: boolean;
    let keys: string[];
    try {
      if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
        return path ? `${path}.__proto__` : '__proto__';
      }
      isArray = isArraySafe(current);
      keys = Object.keys(current);
    } catch {
      continue;
    }
    for (let idx = keys.length - 1; idx >= 0; idx -= 1) {
      const key = keys[idx]!;
      let nextValue: unknown;
      try {
        nextValue = (current as Record<string, unknown>)[key];
      } catch {
        continue;
      }
      stack.push({
        value: nextValue,
        path: formatPathSegment(path, key, isArray),
      });
    }
  }
  return null;
}

// Zod's z.record() silently skips own "__proto__" keys when building its output
// object, which would hide tampered fields from KITE validation and hashing.
const jsonObject = z.preprocess(
  (value, context) => {
    if (typeof value === 'object' && value !== null && !isArraySafe(value)) {
      if (!isAccessibleObject(value)) {
        context.addIssue({
          code: 'custom',
          message: 'KITE JSON objects must be accessible plain objects.',
        });
        return z.NEVER;
      }
      const protoPath = findOwnProtoPath(value);
      if (protoPath !== null) {
        context.addIssue({
          code: 'custom',
          message: `KITE JSON objects must not contain an own __proto__ property. Found at ${protoPath}.`,
        });
        return z.NEVER;
      }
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
  try {
    return Object.prototype.hasOwnProperty.call(record, key)
      ? (record as Record<string, unknown>)[key]
      : undefined;
  } catch {
    return undefined;
  }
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
): void {
  if (!isAccessibleObject(server)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires an MCP server. server must be an object, got ${describeType(server)}.`
    );
  }
  const registerTool = safeProp(server, 'registerTool');
  if (typeof registerTool !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires an MCP server. server.registerTool must be a function, got ${describeType(registerTool)}.`
    );
  }
  if (!isAccessibleObject(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration options must be an object. Got ${describeType(options)}.`
    );
  }
  const service = ownField(options, 'service') as KnoloOpenClawService;
  if (!isAccessibleObject(service)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires a valid service. options.service must be an object, got ${describeType(service)}.`
    );
  }
  const evaluateKite = safeProp(service, 'evaluateKite');
  if (typeof evaluateKite !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires a valid service. options.service.evaluateKite must be a function, got ${describeType(evaluateKite)}.`
    );
  }
  const verifyKite = safeProp(service, 'verifyKite');
  if (typeof verifyKite !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires a valid service. options.service.verifyKite must be a function, got ${describeType(verifyKite)}.`
    );
  }
  const agentId = ownField(options, 'agentId');
  if (typeof agentId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires a non-empty agentId. options.agentId must be a string, got ${describeType(agentId)}.`
    );
  }
  if (!agentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a non-empty agentId. options.agentId must not be blank.'
    );
  }
  const sessionId = ownField(options, 'sessionId');
  if (sessionId !== undefined && typeof sessionId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration sessionId must be a string when present. Got ${describeType(sessionId)}.`
    );
  }
  const prepare = ownField(options, 'prepare');
  if (typeof prepare !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KITE tool registration requires a prepare function. options.prepare must be a function, got ${describeType(prepare)}.`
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
