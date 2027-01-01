import {
  KNOLO_SEARCH_DESCRIPTION,
  KnoloPluginError,
  type KnoloCaller,
  type KnoloOpenClawService,
} from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { SHA256_PATTERN } from './config.js';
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

async function mountedByteSha256(
  service: KnoloOpenClawService,
  imageId: string,
  caller: KnoloCaller
): Promise<string> {
  try {
    return service.readAuthorizedMount(imageId, caller).byteSha256;
  } catch (error) {
    if (
      !(error instanceof KnoloPluginError) ||
      error.code !== 'ACCESS_DENIED'
    ) {
      throw error;
    }
    // The in-memory lookup requires chunk query permission, but get only needs read.
    const [verified] = await service.verify(imageId, caller);
    return verified.byteSha256;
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

  server.registerTool(
    'knolo_get',
    {
      description:
        'Read an authorized Knolo evidence object at the state root returned by search.',
      inputSchema: z.object({
        imageId: z.string().min(1),
        objectId: z.string().min(1),
        stateRoot: z.string().min(1),
        byteSha256: z
          .string()
          .nullish()
          .describe(
            'Require the exact image bytes from knolo_verify (64 lowercase hex characters).'
          ),
        start: z.number().int().min(0).nullish(),
        end: z.number().int().min(0).nullish(),
      }),
      annotations: readOnly,
    },
    async ({ imageId, objectId, stateRoot, byteSha256, start, end }) => {
      try {
        await refresh?.();
        const caller = callerFrom(server, agentId, sessionId);
        const page = service.get(
          {
            imageId,
            objectId,
            stateRoot,
            ...(start === undefined || start === null ? {} : { start }),
            ...(end === undefined || end === null ? {} : { end }),
          },
          caller
        );
        if (byteSha256 == null) return success(await page);
        // Capture both mounts before yielding to a concurrent refresh.
        const [result, actual] = await Promise.all([
          page,
          mountedByteSha256(service, imageId, caller),
        ]);
        if (!SHA256_PATTERN.test(byteSha256)) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            'byteSha256 must be 64 lowercase hex characters.'
          );
        }
        if (byteSha256 !== actual) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `Image ${imageId} does not match the requested byteSha256.`
          );
        }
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
