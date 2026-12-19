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

type SnapshotResult = { ok: true; value: unknown } | { ok: false };

function snapshotWithoutProto(root: unknown): SnapshotResult {
  if (typeof root !== 'object' || root === null) {
    return { ok: true, value: root };
  }
  const clones = new Map<object, object>();
  const stack: Array<
    | { kind: 'visit'; source: object; assign: (value: unknown) => void }
    | { kind: 'recheck'; source: object }
  > = [];
  let snappedRoot: unknown = root;
  stack.push({
    kind: 'visit',
    source: root,
    assign: (value) => {
      snappedRoot = value;
    },
  });

  while (stack.length > 0) {
    const frame = stack.pop()!;
    if (frame.kind === 'recheck') {
      if (Object.prototype.hasOwnProperty.call(frame.source, '__proto__')) {
        return { ok: false };
      }
      continue;
    }
    const current = frame.source;
    if (clones.has(current)) {
      frame.assign(clones.get(current));
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
      return { ok: false };
    }
    if (ArrayBuffer.isView(current)) {
      clones.set(current, current);
      frame.assign(current);
      continue;
    }
    if (Array.isArray(current)) {
      const copy: unknown[] = [];
      clones.set(current, copy);
      frame.assign(copy);
      const keys = Object.keys(current);
      const originalLength = current.length;
      const children: Array<[string, object]> = [];
      for (const key of keys) {
        if (key === '__proto__') {
          return { ok: false };
        }
        const child = (current as unknown as Record<string, unknown>)[key];
        Object.defineProperty(copy, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        if (typeof child === 'object' && child !== null) {
          children.push([key, child]);
        }
      }
      if (copy.length < originalLength) {
        copy.length = originalLength;
      }
      stack.push({ kind: 'recheck', source: current });
      for (let i = children.length - 1; i >= 0; i -= 1) {
        const [key, child] = children[i];
        stack.push({
          kind: 'visit',
          source: child,
          assign: (value) => {
            Object.defineProperty(copy, key, {
              value,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          },
        });
      }
      continue;
    }
    const proto = Object.getPrototypeOf(current);
    if (proto === Object.prototype || proto === null) {
      const copy: Record<string, unknown> = {};
      clones.set(current, copy);
      frame.assign(copy);
      const keys = Object.keys(current);
      const children: Array<[string, object]> = [];
      for (const key of keys) {
        if (key === '__proto__') {
          return { ok: false };
        }
        const child = (current as Record<string, unknown>)[key];
        Object.defineProperty(copy, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        if (typeof child === 'object' && child !== null) {
          children.push([key, child]);
        }
      }
      stack.push({ kind: 'recheck', source: current });
      for (let i = children.length - 1; i >= 0; i -= 1) {
        const [key, child] = children[i];
        stack.push({
          kind: 'visit',
          source: child,
          assign: (value) => {
            Object.defineProperty(copy, key, {
              value,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          },
        });
      }
      continue;
    }
    clones.set(current, current);
    frame.assign(current);
    const keys = Object.keys(current);
    const children: object[] = [];
    for (const key of keys) {
      if (key === '__proto__') {
        return { ok: false };
      }
      const child = (current as Record<string, unknown>)[key];
      if (typeof child === 'object' && child !== null) {
        children.push(child);
      }
    }
    stack.push({ kind: 'recheck', source: current });
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push({
        kind: 'visit',
        source: children[i],
        assign: () => {},
      });
    }
  }
  return { ok: true, value: snappedRoot };
}

// Zod's z.record() silently skips own "__proto__" keys when building its output
// object, which would hide tampered fields from KITE validation and hashing.
// Snapshot plain objects and arrays in a single pass so getters are only read once.
const jsonObject = z.preprocess(
  (value, context) => {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const snapped = snapshotWithoutProto(value);
      if (!snapped.ok) {
        context.addIssue({
          code: 'custom',
          message:
            'KITE JSON objects must not contain an own __proto__ property.',
        });
        return z.NEVER;
      }
      return snapped.value;
    }
    return value;
  },
  z.record(z.string(), z.unknown())
);

// Zod's z.object() silently drops own "__proto__" keys on the top-level tool
// arguments object; reject them explicitly and snapshot top-level own keys once.
function guardTopLevelProto<T extends z.ZodType>(schema: T) {
  return z.preprocess((value, context) => {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      if (Object.prototype.hasOwnProperty.call(value, '__proto__')) {
        context.addIssue({
          code: 'custom',
          message:
            'KITE tool arguments must not contain an own __proto__ property.',
        });
        return z.NEVER;
      }
      const proto = Object.getPrototypeOf(value);
      if (proto === Object.prototype || proto === null) {
        const copy: Record<string, unknown> = {};
        for (const key of Object.keys(value)) {
          if (key === '__proto__') {
            context.addIssue({
              code: 'custom',
              message:
                'KITE tool arguments must not contain an own __proto__ property.',
            });
            return z.NEVER;
          }
          Object.defineProperty(copy, key, {
            value: (value as Record<string, unknown>)[key],
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
        if (Object.prototype.hasOwnProperty.call(value, '__proto__')) {
          context.addIssue({
            code: 'custom',
            message:
              'KITE tool arguments must not contain an own __proto__ property.',
          });
          return z.NEVER;
        }
        return copy;
      }
    }
    return value;
  }, schema);
}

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

  server.registerTool(
    'knolo_kite_evaluate',
    {
      description: KNOLO_KITE_EVALUATE_DESCRIPTION,
      inputSchema: guardTopLevelProto(z.object(fields)),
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
      inputSchema: guardTopLevelProto(
        z.object({ ...fields, certificate: jsonObject })
      ),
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
