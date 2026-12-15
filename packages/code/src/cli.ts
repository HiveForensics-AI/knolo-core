import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { CodeImageError } from './errors.js';
import { createCodeMcpServer } from './server.js';
import {
  codeImageBuild,
  codeImageExpand,
  codeImageQuery,
  codeImageStatus,
  codeImageStructure,
  failure,
  type CodeToolFailure,
  type CodeToolResult,
} from './tools.js';
import type { CodeKind } from './scan.js';

const USAGE = `knolo-code <command>

Commands:
  build [--root dir]
  status [--root dir]
  query [--root dir] [--top-k 5] [--path file] [--type kind] <text>
  structure [--root dir] <path-or-symbol>
  expand [--root dir] [--start n] [--end n] <chunk-id>
  mcp

The mcp command speaks JSON-RPC on stdout. Other commands print one JSON object.`;

const COMMAND_FLAGS: Record<string, ReadonlySet<string>> = {
  build: new Set(['--root']),
  status: new Set(['--root']),
  query: new Set(['--root', '--path', '--type', '--top-k']),
  structure: new Set(['--root']),
  expand: new Set(['--root', '--start', '--end']),
};

export async function main(argv: readonly string[]): Promise<number> {
  if (argv.length === 0 || hasHelpFlag(argv)) {
    console.error(USAGE);
    return argv.length === 0 ? 1 : 0;
  }
  const [command = '', ...rest] = argv;
  if (command === 'mcp') {
    if (rest.length > 0) {
      console.log(
        JSON.stringify({
          ok: false,
          error: 'CODE_QUERY',
          message: 'mcp does not accept additional arguments.',
        } satisfies CodeToolFailure)
      );
      return 1;
    }
    serveStdio(() => createCodeMcpServer());
    console.error('knolo-code: serving stdio');
    return 0;
  }
  try {
    const parsed = parseArgs(command, rest);
    const result = await run(command, parsed);
    console.log(JSON.stringify(result));
    return result.ok ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify(failure(error)));
    return 1;
  }
}

async function run(
  command: string,
  parsed: ParsedArgs
): Promise<CodeToolResult | CodeToolFailure> {
  if (command === 'build') {
    if (parsed.positionals.length > 0) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'build does not accept positional arguments.',
      };
    }
    return codeImageBuild(parsed.root);
  }
  if (command === 'status') {
    if (parsed.positionals.length > 0) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'status does not accept positional arguments.',
      };
    }
    return codeImageStatus(parsed.root);
  }
  if (command === 'query') {
    const query = parsed.positionals.join(' ');
    if (!query) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'query requires text.',
      };
    }
    return codeImageQuery({
      root: parsed.root,
      query,
      ...(parsed.topK === undefined ? {} : { topK: parsed.topK }),
      ...(parsed.path === undefined ? {} : { path: parsed.path }),
      ...(parsed.type === undefined ? {} : { type: parsed.type }),
    });
  }
  if (command === 'structure') {
    if (parsed.positionals.length !== 1 || !parsed.positionals[0]) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'structure requires one path or symbol.',
      };
    }
    return codeImageStructure(parsed.positionals[0], parsed.root);
  }
  if (command === 'expand') {
    if (parsed.positionals.length !== 1 || !parsed.positionals[0]) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'expand requires one chunk id.',
      };
    }
    return codeImageExpand({
      root: parsed.root,
      chunkId: parsed.positionals[0],
      ...(parsed.start === undefined ? {} : { start: parsed.start }),
      ...(parsed.end === undefined ? {} : { end: parsed.end }),
    });
  }
  return {
    ok: false,
    error: 'CODE_QUERY',
    message: `Unknown command ${command}.`,
  };
}

type ParsedArgs = {
  root?: string;
  path?: string;
  type?: CodeKind;
  topK?: number;
  start?: number;
  end?: number;
  positionals: string[];
};

function hasHelpFlag(argv: readonly string[]): boolean {
  for (const token of argv) {
    if (token === '--') return false;
    if (token === '--help' || token === '-h') return true;
  }
  return false;
}

function parseArgs(command: string, argv: readonly string[]): ParsedArgs {
  const allowed = COMMAND_FLAGS[command];
  if (!allowed) {
    throw new CodeImageError('CODE_QUERY', `Unknown command ${command}.`);
  }
  const parsed: ParsedArgs = { positionals: [] };
  let afterSeparator = false;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (!afterSeparator && token === '--') {
      afterSeparator = true;
      continue;
    }
    if (!afterSeparator && token.startsWith('-')) {
      if (!allowed.has(token)) {
        throw new CodeImageError(
          'CODE_QUERY',
          `Unknown or unsupported option ${token}.`
        );
      }
      const next = argv[index + 1];
      if (token === '--root' || token === '--path' || token === '--type') {
        if (next === undefined || next.length === 0 || next.startsWith('--')) {
          throw new CodeImageError('CODE_QUERY', `${token} requires a value.`);
        }
        if (token === '--root') parsed.root = next;
        else if (token === '--path') parsed.path = next;
        else parsed.type = next as CodeKind;
        index += 1;
        continue;
      }
      if (token === '--top-k') {
        if (next === undefined || next.startsWith('--')) {
          throw new CodeImageError('CODE_QUERY', `${token} requires a value.`);
        }
        parsed.topK = parseIntegerOption(token, next, 'CODE_QUERY');
        index += 1;
        continue;
      }
      if (token === '--start' || token === '--end') {
        if (next === undefined || next.startsWith('--')) {
          throw new CodeImageError('CODE_QUERY', `${token} requires a value.`);
        }
        const value = parseIntegerOption(token, next, 'CODE_RANGE');
        if (token === '--start') parsed.start = value;
        else parsed.end = value;
        index += 1;
        continue;
      }
    }
    parsed.positionals.push(token);
  }
  return parsed;
}

function parseIntegerOption(
  flag: string,
  raw: string,
  code: 'CODE_QUERY' | 'CODE_RANGE'
): number {
  if (!/^-?\d+$/u.test(raw)) {
    throw new CodeImageError(code, `${flag} must be an integer.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new CodeImageError(code, `${flag} must be a safe integer.`);
  }
  return value;
}
