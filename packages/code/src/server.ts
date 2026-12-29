import { types } from 'node:util';
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { asCodeImageError } from './errors.js';
import {
  codeImageBuild,
  codeImageExpand,
  codeImageQuery,
  codeImageStatus,
  codeImageStructure,
} from './tools.js';

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const kinds = z.enum(['structure', 'class', 'method', 'function', 'export']);

const nonNegativeInt = z
  .number()
  .int()
  .min(0)
  .refine((value) => !Object.is(value, -0), {
    message: 'Offset must not be -0.',
  });

export type CodeMcpToolHandlers = {
  codeImageStatus: typeof codeImageStatus;
  codeImageBuild: typeof codeImageBuild;
  codeImageQuery: typeof codeImageQuery;
  codeImageStructure: typeof codeImageStructure;
  codeImageExpand: typeof codeImageExpand;
};

const defaultHandlers: CodeMcpToolHandlers = {
  codeImageStatus,
  codeImageBuild,
  codeImageQuery,
  codeImageStructure,
  codeImageExpand,
};

function isPlainObjectSafe(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value)
    ) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function resolveHandlers(
  overrides?: Partial<CodeMcpToolHandlers>
): CodeMcpToolHandlers {
  if (overrides === undefined) return defaultHandlers;
  if (!isPlainObjectSafe(overrides)) {
    throw new TypeError('Code MCP server handlers must be a plain object.');
  }
  const pick = <K extends keyof CodeMcpToolHandlers>(
    key: K
  ): CodeMcpToolHandlers[K] => {
    let value: unknown;
    try {
      value = Object.prototype.hasOwnProperty.call(overrides, key)
        ? overrides[key]
        : undefined;
    } catch {
      throw new TypeError(`Cannot read handler "${String(key)}".`);
    }
    if (value === undefined) return defaultHandlers[key];
    if (typeof value !== 'function') {
      throw new TypeError(`Handler "${String(key)}" must be a function.`);
    }
    return value as CodeMcpToolHandlers[K];
  };
  return {
    codeImageStatus: pick('codeImageStatus'),
    codeImageBuild: pick('codeImageBuild'),
    codeImageQuery: pick('codeImageQuery'),
    codeImageStructure: pick('codeImageStructure'),
    codeImageExpand: pick('codeImageExpand'),
  };
}

export function createCodeMcpServer(
  overrides?: Partial<CodeMcpToolHandlers>
): McpServer {
  const handlers = resolveHandlers(overrides);
  const server = new McpServer({ name: 'knolo-code', version: '0.1.0' });

  server.registerTool(
    'code_image_status',
    {
      description:
        'Report whether the local code Knowledge Image pin exists. Call this before reading whole source files.',
      inputSchema: z.object({
        root: z.string().min(1).optional(),
      }),
      annotations: readOnly,
    },
    async ({ root }) => runTool(() => handlers.codeImageStatus(root))
  );

  server.registerTool(
    'code_image_build',
    {
      description:
        'Rebuild the local V4 code Knowledge Image for a workspace. The raw sources stay on disk. The image stores chunks and structure skeletons.',
      inputSchema: z.object({
        root: z.string().min(1).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ root }) => runTool(() => handlers.codeImageBuild(root))
  );

  server.registerTool(
    'code_image_query',
    {
      description:
        'Search the code image for a few lexical chunks. Prefer this after code_image_structure. Query expansion and embeddings are off.',
      inputSchema: z.object({
        query: z.string().min(1),
        root: z.string().min(1).optional(),
        topK: z.number().int().min(1).max(20).optional(),
        path: z.string().min(1).optional(),
        type: kinds.optional(),
      }),
      annotations: readOnly,
    },
    async (input) => runTool(() => handlers.codeImageQuery(input))
  );

  server.registerTool(
    'code_image_structure',
    {
      description:
        'Return the signature skeleton for one file path or symbol. It is much smaller than the file.',
      inputSchema: z.object({
        pathOrSymbol: z.string().min(1),
        root: z.string().min(1).optional(),
      }),
      annotations: readOnly,
    },
    async ({ pathOrSymbol, root }) =>
      runTool(() => handlers.codeImageStructure(pathOrSymbol, root))
  );

  server.registerTool(
    'code_image_expand',
    {
      description:
        'Return one chunk, or a UTF-8 byte range inside that chunk, after the agent has chosen an id.',
      inputSchema: z.object({
        chunkId: z.string().min(1),
        root: z.string().min(1).optional(),
        start: nonNegativeInt.optional(),
        end: nonNegativeInt.optional(),
      }),
      annotations: readOnly,
    },
    async (input) => runTool(() => handlers.codeImageExpand(input))
  );

  return server;
}

const FALLBACK_FAILURE_TEXT = JSON.stringify({
  ok: false,
  error: 'CODE_IMAGE_FAILED',
  message: 'The code image request failed.',
});

async function runTool(action: () => Promise<{ ok: boolean }>): Promise<{
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}> {
  try {
    return respond(await action());
  } catch (error) {
    return respond(formatUnexpectedFailure(error));
  }
}

function formatUnexpectedFailure(error: unknown): {
  ok: false;
  error: string;
  message: string;
} {
  try {
    const normalized = asCodeImageError(error);
    const code =
      typeof normalized.code === 'string' && normalized.code.trim().length > 0
        ? normalized.code
        : 'CODE_IMAGE_FAILED';
    const message =
      typeof normalized.message === 'string' &&
      normalized.message.trim().length > 0
        ? normalized.message
        : 'The code image request failed.';
    return { ok: false, error: code, message };
  } catch {
    return {
      ok: false,
      error: 'CODE_IMAGE_FAILED',
      message: 'The code image request failed.',
    };
  }
}

function respond(result: { ok: boolean }): {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
} {
  try {
    const ok = Boolean(result && typeof result === 'object' && result.ok);
    const text = JSON.stringify(result);
    if (typeof text !== 'string') {
      return {
        isError: true,
        content: [{ type: 'text', text: FALLBACK_FAILURE_TEXT }],
      };
    }
    if (ok) return { content: [{ type: 'text', text }] };
    return { isError: true, content: [{ type: 'text', text }] };
  } catch {
    return {
      isError: true,
      content: [{ type: 'text', text: FALLBACK_FAILURE_TEXT }],
    };
  }
}
