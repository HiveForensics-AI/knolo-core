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

const MAX_JSON_DEPTH = 64;

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (safeIsArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function isObjectLike(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (safeIsArray(value)) return false;
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function safeReadOwnField(
  record: object,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    return {
      ok: true,
      value: hasOwn(record, key)
        ? (record as Record<string, unknown>)[key]
        : undefined,
    };
  } catch {
    return { ok: false };
  }
}

function safeReadProperty(
  record: object,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    return {
      ok: true,
      value: (record as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

type SnapshotResult =
  { ok: true; value: unknown } | { ok: false; message: string };

function snapshotJsonValue(
  value: unknown,
  depth: number,
  seen: Set<object>
): SnapshotResult {
  if (depth > MAX_JSON_DEPTH) {
    return {
      ok: false,
      message: 'KITE JSON payload exceeds maximum nesting depth.',
    };
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return {
        ok: false,
        message: 'KITE JSON numbers must be finite.',
      };
    }
    return { ok: true, value };
  }
  if (typeof value === 'bigint' || typeof value === 'symbol') {
    return {
      ok: false,
      message: 'KITE JSON values must not contain bigint or symbol.',
    };
  }
  if (typeof value !== 'object') {
    return {
      ok: false,
      message: 'KITE JSON values must be JSON-compatible.',
    };
  }
  if (seen.has(value)) {
    return {
      ok: false,
      message: 'KITE JSON payload must not contain cycles.',
    };
  }
  seen.add(value);
  try {
    try {
      if (hasOwn(value, '__proto__')) {
        return {
          ok: false,
          message:
            'KITE JSON objects must not contain an own __proto__ property.',
        };
      }
    } catch {
      return {
        ok: false,
        message: 'KITE JSON payload could not be read.',
      };
    }
    if (safeIsArray(value)) {
      let keys: string[];
      let len: number;
      try {
        len = value.length;
        keys = Object.keys(value);
      } catch {
        return {
          ok: false,
          message: 'KITE JSON array could not be read.',
        };
      }
      if (
        typeof len !== 'number' ||
        !Number.isInteger(len) ||
        len < 0 ||
        len > 0xffffffff
      ) {
        return {
          ok: false,
          message: 'KITE JSON array length is invalid.',
        };
      }
      const out: unknown[] = [];
      try {
        out.length = len;
      } catch {
        return {
          ok: false,
          message: 'KITE JSON array length is invalid.',
        };
      }
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (key === '__proto__') {
          return {
            ok: false,
            message:
              'KITE JSON objects must not contain an own __proto__ property.',
          };
        }
        if (key === 'length') {
          return {
            ok: false,
            message: 'KITE JSON array could not be read.',
          };
        }
        let item: unknown;
        try {
          item = (value as unknown as Record<string, unknown>)[key];
        } catch {
          return {
            ok: false,
            message: 'KITE JSON array element could not be read.',
          };
        }
        const snapped = snapshotJsonValue(item, depth + 1, seen);
        if (!snapped.ok) return snapped;
        try {
          Object.defineProperty(out, key, {
            value: snapped.value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        } catch {
          return {
            ok: false,
            message: 'KITE JSON array could not be read.',
          };
        }
      }
      return { ok: true, value: out };
    }
    if (!isPlainObject(value)) {
      return {
        ok: false,
        message: 'KITE JSON objects must be plain records.',
      };
    }
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      return {
        ok: false,
        message: 'KITE JSON object could not be read.',
      };
    }
    const out: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key === '__proto__') {
        return {
          ok: false,
          message:
            'KITE JSON objects must not contain an own __proto__ property.',
        };
      }
      let item: unknown;
      try {
        item = value[key];
      } catch {
        return {
          ok: false,
          message: 'KITE JSON object property could not be read.',
        };
      }
      const snapped = snapshotJsonValue(item, depth + 1, seen);
      if (!snapped.ok) return snapped;
      Object.defineProperty(out, key, {
        value: snapped.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

// Single-read deep snapshot blocks TOCTOU getter swaps, own "__proto__" keys,
// non-plain object coercion (e.g. Date/Map/RegExp), bigint/symbol, and cycles.
const jsonObject = z.preprocess(
  (value, context) => {
    if (!isPlainObject(value)) {
      context.addIssue({
        code: 'custom',
        message: 'KITE JSON input must be a plain object.',
      });
      return z.NEVER;
    }
    const snapped = snapshotJsonValue(value, 0, new Set<object>());
    if (!snapped.ok) {
      context.addIssue({
        code: 'custom',
        message: snapped.message,
      });
      return z.NEVER;
    }
    return snapped.value;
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
  const completeness = value.completeness;
  const changes = value.changes;
  const bounds = value.bounds;
  const graph = value.graph;
  const question = value.question;
  const asOf = value.asOf;
  return {
    mountId: value.mountId,
    contract: value.contract,
    rules: value.rules,
    ...(omitted(completeness) ? {} : { completeness }),
    ...(omitted(changes) ? {} : { changes }),
    ...(omitted(bounds) ? {} : { bounds }),
    ...(omitted(graph) ? {} : { graph }),
    ...(omitted(question) ? {} : { question }),
    ...(omitted(asOf) ? {} : { asOf }),
  };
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
  if (!isObjectLike(server)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires an MCP server.'
    );
  }
  const registerToolField = safeReadProperty(server, 'registerTool');
  if (!registerToolField.ok || typeof registerToolField.value !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires an MCP server.'
    );
  }
  const registerTool = (
    registerToolField.value as McpServer['registerTool']
  ).bind(server) as McpServer['registerTool'];

  if (!isObjectLike(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration options must be an object.'
    );
  }
  const optSnap = Object.create(null) as Record<string, unknown>;
  for (const key of ['service', 'agentId', 'sessionId', 'prepare'] as const) {
    const field = safeReadOwnField(options, key);
    if (!field.ok) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'KITE tool registration options must be an object.'
      );
    }
    optSnap[key] = field.value;
  }

  const service = optSnap['service'] as KnoloOpenClawService;
  if (!isObjectLike(service)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a valid service.'
    );
  }
  const evaluateKiteField = safeReadProperty(service, 'evaluateKite');
  const verifyKiteField = safeReadProperty(service, 'verifyKite');
  if (
    !evaluateKiteField.ok ||
    typeof evaluateKiteField.value !== 'function' ||
    !verifyKiteField.ok ||
    typeof verifyKiteField.value !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a valid service.'
    );
  }
  const evaluateKite =
    evaluateKiteField.value as KnoloOpenClawService['evaluateKite'];
  const verifyKite =
    verifyKiteField.value as KnoloOpenClawService['verifyKite'];

  const agentId = optSnap['agentId'];
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a non-empty agentId.'
    );
  }
  const sessionId = optSnap['sessionId'];
  if (sessionId !== undefined && typeof sessionId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration sessionId must be a string when present.'
    );
  }
  const prepare = optSnap['prepare'];
  if (typeof prepare !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a prepare function.'
    );
  }
  const runPrepare = prepare as () => Promise<void>;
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

  registerTool(
    'knolo_kite_evaluate',
    {
      description: KNOLO_KITE_EVALUATE_DESCRIPTION,
      inputSchema: z.object(fields),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await runPrepare();
        return success(
          await evaluateKite.call(
            service,
            kiteRequest(args),
            callerFrom(server, agentId, sessionId)
          )
        );
      } catch (error) {
        return failure(error);
      }
    }
  );

  registerTool(
    'knolo_kite_verify',
    {
      description: KNOLO_KITE_VERIFY_DESCRIPTION,
      inputSchema: z.object({ ...fields, certificate: jsonObject }),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await runPrepare();
        return success(
          await verifyKite.call(
            service,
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
