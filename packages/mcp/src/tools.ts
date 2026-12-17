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
  const {
    service,
    agentId,
    sessionId,
    maxHits,
    graphs,
    hasKite,
    refresh,
    beforeRead,
  } = options;
  if (!Number.isInteger(maxHits) || maxHits < 1) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'maxHits must be a positive integer.'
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
      inputSchema: z.object({
        query: z.string().min(1),
        imageIds: z.array(z.string().min(1)).nullish(),
        limit: z.number().int().min(1).nullish(),
      }),
      annotations: readOnly,
    },
    async ({ query, imageIds, limit }, ctx) => {
      try {
        // A cancelled search can still be waiting on a shared rebuild or
        // queued behind another receipt. Keep the guard request-local.
        const assertActive = () => ctx?.mcpReq.signal.throwIfAborted();
        assertActive();
        await prepare();
        assertActive();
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
          callerFrom(server, agentId, sessionId),
          assertActive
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
      inputSchema: z.object({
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
      inputSchema: z.object({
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
      inputSchema: z.object({}),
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
