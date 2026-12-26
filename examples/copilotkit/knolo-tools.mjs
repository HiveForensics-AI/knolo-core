import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  KNOLO_SEARCH_DESCRIPTION,
  KnoloOpenClawService,
} from '../../packages/knolo-tools/dist/index.js';

/**
 * Load a standard knolo-mcp.json / knolo-tools config file and validate that
 * required pin fields exist before mounting.
 */
export async function loadKnoloConfigFile(configPath) {
  if (typeof configPath !== 'string' || !path.isAbsolute(configPath)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  const raw = JSON.parse(await readFile(configPath, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Knolo config must be a JSON object.');
  }
  return raw;
}

/**
 * Create CopilotKit `@copilotkit/runtime/v2` `defineTool`-compatible server
 * tools backed in-process by `@knolo/core` and `@knolo/tools`.
 *
 * Pass `{ defineTool }` from `@copilotkit/runtime/v2` when registering with a
 * `BuiltInAgent`, or omit it to inspect/invoke the raw `{ name, description,
 * parameters, execute }` definitions directly in tests.
 */
export async function createKnoloCopilotTools(config, options = {}) {
  const agentId =
    typeof options.agentId === 'string' && options.agentId.trim()
      ? options.agentId.trim()
      : typeof config.agentId === 'string' && config.agentId.trim()
        ? config.agentId.trim()
        : 'copilotkit';

  const service = await KnoloOpenClawService.create({
    mounts: config.mounts,
    auditDir: config.auditDir,
    maxHits: config.maxHits,
    maxImageBytes: config.maxImageBytes,
    maxExcerptBytes: config.maxExcerptBytes,
    maxQueryBytes: config.maxQueryBytes,
    maxAuditRecords: config.maxAuditRecords,
    maxAuditBytes: config.maxAuditBytes,
    grokHome: config.grokHome,
  });

  const caller = () => ({
    agentId,
    ...(typeof options.sessionId === 'string' && options.sessionId.trim()
      ? { sessionId: options.sessionId.trim() }
      : {}),
  });

  const wrap =
    typeof options.defineTool === 'function'
      ? (def) => options.defineTool(def)
      : (def) => def;

  const knoloSearch = wrap({
    name: 'knolo_search',
    description: KNOLO_SEARCH_DESCRIPTION,
    parameters: z.object({
      query: z.string().min(1),
      imageIds: z.array(z.string().min(1)).optional(),
      limit: z.number().int().min(1).optional(),
    }),
    execute: async ({ query, imageIds, limit }) => {
      const result = await service.search(
        {
          query,
          ...(imageIds ? { imageIds } : {}),
          ...(limit !== undefined ? { limit } : {}),
        },
        caller()
      );
      return {
        ...result,
        citations: result.hits.map((hit) => ({
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: hit.stateRoot,
          receiptId: hit.receiptId,
          planRoot: hit.planRoot,
          resultRoot: hit.resultRoot,
          excerpt: hit.excerpt,
          match: hit.match,
        })),
      };
    },
  });

  const knoloGet = wrap({
    name: 'knolo_get',
    description:
      'Read an authorized Knolo evidence object at the state root returned by knolo_search.',
    parameters: z.object({
      imageId: z.string().min(1),
      objectId: z.string().min(1),
      stateRoot: z.string().min(1),
      start: z.number().int().min(0).optional(),
      end: z.number().int().min(0).optional(),
    }),
    execute: async ({ imageId, objectId, stateRoot, start, end }) => {
      return service.get(
        {
          imageId,
          objectId,
          stateRoot,
          ...(start !== undefined ? { start } : {}),
          ...(end !== undefined ? { end } : {}),
        },
        caller()
      );
    },
  });

  const knoloVerify = wrap({
    name: 'knolo_verify',
    description:
      'Verify local Knowledge Image bytes, sha256 pin, and V5 stateRoot for mounted images.',
    parameters: z.object({
      imageId: z.string().min(1).optional(),
    }),
    execute: async ({ imageId } = {}) => {
      const results = await service.verify(imageId, caller());
      return { results };
    },
  });

  const knoloStatus = wrap({
    name: 'knolo_status',
    description:
      'List verified Knolo Knowledge Image mounts visible to this CopilotKit agent.',
    parameters: z.object({}),
    execute: async () => {
      const mounts = await service.statusWithFreshness(caller());
      return { mounts };
    },
  });

  return {
    agentId,
    service,
    tools: [knoloSearch, knoloGet, knoloVerify, knoloStatus],
    byName: {
      knolo_search: knoloSearch,
      knolo_get: knoloGet,
      knolo_verify: knoloVerify,
      knolo_status: knoloStatus,
    },
  };
}
