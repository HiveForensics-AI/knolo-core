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

function ownOption(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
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
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Tool registration options must be an object.'
    );
  }
  const record = options as Record<string, unknown>;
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

  if (!service || typeof service !== 'object') {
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
  if (
    typeof maxHits !== 'number' ||
    !Number.isSafeInteger(maxHits) ||
    maxHits < 1
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'maxHits must be a positive safe integer.'
    );
  }
  if (!(graphs instanceof Map)) {
    throw new KnoloPluginError('IMAGE_INVALID', 'graphs must be a Map.');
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
      inputSchema: z.object({
        query: z.string().min(1),
        imageIds: z.array(z.string().min(1)).nullish(),
        limit: z.number().int().min(1).nullish(),
      }),
      annotations: readOnly,
    },
    async ({ query, imageIds, limit }) => {
      try {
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

  const evidenceRef = {
    imageId: z.string().min(1),
    objectId: z.string().min(1),
    stateRoot: z.string().min(1),
  };
  const byteOffset = z.number().int().min(0);
  server.registerTool(
    'knolo_get',
    {
      description:
        'Read an authorized excerpt using imageId, objectId and stateRoot from one knolo_search hit. Use UTF-8 character boundaries for the byte range [start, end). To continue, set start to the returned end and keep the original upper bound.',
      inputSchema: z.object({
        ...evidenceRef,
        start: byteOffset
          .nullish()
          .describe('Inclusive UTF-8 byte offset (default 0).'),
        end: byteOffset
          .nullish()
          .describe('Exclusive UTF-8 byte offset (default: end of object).'),
      }),
      outputSchema: z.looseObject({
        ...evidenceRef,
        kind: z.string(),
        content: z.string(),
        start: byteOffset.describe('Inclusive UTF-8 byte offset.'),
        end: byteOffset.describe(
          'Exclusive UTF-8 byte offset after this excerpt. May be less than the requested end.'
        ),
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
