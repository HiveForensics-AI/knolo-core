import {
  KNOLO_SEARCH_DESCRIPTION,
  KnoloPluginError,
  type KnoloOpenClawService,
} from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { PinnedKarGraph } from './graphs.js';
import { registerKarTools } from './kar-tools.js';
import { registerKiteTools } from './kite-tools.js';
import type { ImageRefresh } from './refresh.js';
import { callerFrom, failure, success } from './tool-response.js';

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function isExoticBrandedObject(value: object): boolean {
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // Not a Promise instance.
  }
  if (WEAK_REF_DEREF) {
    try {
      Reflect.apply(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef instance.
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // Not a FinalizationRegistry instance.
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !isExoticBrandedObject(value);
  } catch {
    return false;
  }
}

function ownOption(record: Record<string, unknown>, key: string): unknown {
  try {
    return Reflect.apply(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Tool registration option ${key} could not be read.`
    );
  }
}

export function registerKnoloTools(
  server: McpServer,
  options: {
    service: KnoloOpenClawService;
    agentId: string;
    sessionId?: string;
    maxHits: number;
    graphs: ReadonlyMap<string, PinnedKarGraph>;
    hasKite?: boolean;
    refresh?: ImageRefresh;
    beforeRead?: () => Promise<void>;
  }
): void {
  let validServer = false;
  try {
    validServer = Boolean(
      server &&
      typeof server === 'object' &&
      !Array.isArray(server) &&
      typeof server.registerTool === 'function'
    );
  } catch {
    validServer = false;
  }
  if (!validServer) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Tool registration requires a valid MCP server.'
    );
  }
  if (!isPlainRecord(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Tool registration options must be a plain object.'
    );
  }
  const record = options;
  const service = ownOption(record, 'service') as KnoloOpenClawService;
  const agentId = ownOption(record, 'agentId') as string;
  const sessionId = ownOption(record, 'sessionId') as string | undefined;
  const maxHits = ownOption(record, 'maxHits') as number;
  const graphs = ownOption(record, 'graphs') as ReadonlyMap<
    string,
    PinnedKarGraph
  >;
  const hasKite = ownOption(record, 'hasKite') as boolean | undefined;
  const refresh = ownOption(record, 'refresh') as ImageRefresh | undefined;
  const beforeRead = ownOption(record, 'beforeRead') as
    (() => Promise<void>) | undefined;

  let validService = false;
  try {
    validService = Boolean(
      service &&
      typeof service === 'object' &&
      !Array.isArray(service) &&
      typeof service.search === 'function' &&
      (hasKite !== undefined || typeof service.hasKiteMount === 'function')
    );
  } catch {
    validService = false;
  }
  if (!validService) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'service must be a valid KnoloOpenClawService instance.'
    );
  }
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'agentId must be a non-empty string.'
    );
  }
  if (sessionId !== undefined && typeof sessionId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'sessionId must be a string when provided.'
    );
  }
  if (
    typeof maxHits !== 'number' ||
    !Number.isSafeInteger(maxHits) ||
    Object.is(maxHits, -0) ||
    maxHits < 1
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'maxHits must be a positive safe integer.'
    );
  }
  let isGraphsMap = false;
  try {
    isGraphsMap = graphs instanceof Map;
  } catch {
    isGraphsMap = false;
  }
  if (!isGraphsMap) {
    throw new KnoloPluginError('IMAGE_INVALID', 'graphs must be a Map.');
  }
  if (hasKite !== undefined && typeof hasKite !== 'boolean') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'hasKite must be a boolean when provided.'
    );
  }
  if (refresh !== undefined && typeof refresh !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'refresh must be a function when provided.'
    );
  }
  if (beforeRead !== undefined && typeof beforeRead !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'beforeRead must be a function when provided.'
    );
  }
  const prepare = async () => {
    if (beforeRead) {
      await beforeRead();
      return;
    }
    await refresh?.();
  };

  server.registerTool(
    'knolo_search',
    {
      description: KNOLO_SEARCH_DESCRIPTION,
      inputSchema: z.strictObject({
        query: z.string().min(1),
        imageIds: z.array(z.string().min(1)).nullish(),
        limit: z.number().int().min(1).nullish(),
      }),
      annotations: readOnly,
    },
    async ({ query, imageIds, limit }) => {
      try {
        if (!query.normalize('NFKC').trim()) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            'query must not be empty.'
          );
        }
        await prepare();
        const result = await service.search(
          {
            query,
            ...(imageIds === undefined || imageIds === null
              ? {}
              : { imageIds }),
            limit:
              limit === undefined || limit === null
                ? maxHits
                : Math.min(limit, maxHits),
          },
          callerFrom(server, agentId, sessionId)
        );
        return success(result);
      } catch (error) {
        return failure(error);
      }
    }
  );

  server.registerTool(
    'knolo_get',
    {
      description:
        'Read an authorized Knolo evidence object at the state root returned by search.',
      inputSchema: z.strictObject({
        imageId: z.string().min(1),
        objectId: z.string().min(1),
        stateRoot: z.string().min(1),
        start: z.number().int().min(0).nullish(),
        end: z.number().int().min(0).nullish(),
      }),
      annotations: readOnly,
    },
    async ({ imageId, objectId, stateRoot, start, end }) => {
      try {
        await refresh?.();
        const result = await service.get(
          {
            imageId,
            objectId,
            stateRoot,
            ...(start === undefined || start === null ? {} : { start }),
            ...(end === undefined || end === null ? {} : { end }),
          },
          callerFrom(server, agentId, sessionId)
        );
        return success(result);
      } catch (error) {
        return failure(error);
      }
    }
  );

  server.registerTool(
    'knolo_verify',
    {
      description:
        'Verify the local bytes and V5 roots for approved Knolo Knowledge Images. A matching pin stays valid when sources are stale. builtAt and stale are set only when the mount records source roots.',
      inputSchema: z.strictObject({
        imageId: z.string().min(1).nullish(),
      }),
      annotations: readOnly,
    },
    async ({ imageId }) => {
      try {
        await refresh?.();
        const results = await service.verify(
          imageId ?? undefined,
          callerFrom(server, agentId, sessionId)
        );
        return success({ results });
      } catch (error) {
        return failure(error);
      }
    }
  );

  server.registerTool(
    'knolo_status',
    {
      description:
        'Show the caller-visible, verified Knolo Knowledge Image mounts. When a mount records source roots, the result includes builtAt and whether those sources are stale.',
      inputSchema: z.strictObject({}),
      annotations: readOnly,
    },
    async () => {
      try {
        await prepare();
        return success({
          mounts: await service.statusWithFreshness(
            callerFrom(server, agentId, sessionId)
          ),
        });
      } catch (error) {
        return failure(error);
      }
    }
  );

  if (graphs.size > 0) {
    registerKarTools(server, {
      service,
      agentId,
      ...(sessionId === undefined ? {} : { sessionId }),
      graphs,
      refresh,
    });
  }
  if (hasKite ?? service.hasKiteMount()) {
    registerKiteTools(server, {
      service,
      agentId,
      ...(sessionId === undefined ? {} : { sessionId }),
      prepare,
    });
  }
}
