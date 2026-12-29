import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createCodeMcpServer } from './server.js';
import {
  codeImageBuild,
  codeImageExpand,
  codeImageQuery,
  codeImageStatus,
  codeImageStructure,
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

export async function main(argv: readonly string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    console.error(USAGE);
    return argv.length === 0 ? 1 : 0;
  }
  const [command, ...rest] = argv;
  if (command === 'mcp') {
    if (rest.length > 0) {
      const failed: CodeToolFailure = {
        ok: false,
        error: 'CODE_QUERY',
        message: `Unknown argument ${rest[0]} for mcp.`,
      };
      console.log(JSON.stringify(failed));
      return 1;
    }
    serveStdio(() => createCodeMcpServer());
    console.error('knolo-code: serving stdio');
    return 0;
  }
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(command ?? '', rest);
  } catch (error) {
    const failed: CodeToolFailure = {
      ok: false,
      error: 'CODE_QUERY',
      message: error instanceof Error ? error.message : 'Invalid arguments.',
    };
    console.log(JSON.stringify(failed));
    return 1;
  }
  try {
    const result = await run(command ?? '', parsed);
    console.log(JSON.stringify(result));
    return result.ok ? 0 : 1;
  } catch {
    const failed: CodeToolFailure = {
      ok: false,
      error: 'CODE_IMAGE_FAILED',
      message: 'The code image request failed.',
    };
    console.log(JSON.stringify(failed));
    return 1;
  }
}

async function run(
  command: string,
  parsed: ParsedArgs
): Promise<CodeToolResult | CodeToolFailure> {
  if (command === 'build') return codeImageBuild(parsed.root);
  if (command === 'status') return codeImageStatus(parsed.root);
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
    const target = parsed.positionals[0];
    if (!target) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'structure requires a path or symbol.',
      };
    }
    return codeImageStructure(target, parsed.root);
  }
  if (command === 'expand') {
    const chunkId = parsed.positionals[0];
    if (!chunkId) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'expand requires a chunk id.',
      };
    }
    return codeImageExpand({
      root: parsed.root,
      chunkId,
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

// Flags each command accepts. Anything else is an error, never ignored:
// a misspelled --root must not build or query the default workspace, and
// an unknown flag must not silently become part of the query text.
const COMMAND_FLAGS: Record<string, ReadonlySet<string>> = {
  build: new Set(['--root']),
  status: new Set(['--root']),
  query: new Set(['--root', '--top-k', '--path', '--type']),
  structure: new Set(['--root']),
  expand: new Set(['--root', '--start', '--end']),
};

const CODE_KINDS = new Set<string>([
  'structure',
  'class',
  'method',
  'function',
  'export',
]);

function integerFlag(name: string, value: string): number {
  // Number() would coerce '0x10', '1e2', '+5', and ' 5' into integers the
  // caller never wrote. Only plain decimal digits are accepted.
  if (!/^(0|[1-9]\d*)$/u.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error(`${name} must be a whole number.`);
  }
  return Number(value);
}

function parseArgs(command: string, argv: readonly string[]): ParsedArgs {
  const allowed = COMMAND_FLAGS[command];
  if (!allowed) {
    // Unknown commands are reported by run(); still reject flag-shaped
    // tokens so they cannot be mistaken for accepted arguments.
    return { positionals: [...argv] };
  }
  const parsed: ParsedArgs = { positionals: [] };
  const seen = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (token === '--') {
      parsed.positionals.push(...argv.slice(index + 1));
      break;
    }
    if (!token.startsWith('--')) {
      parsed.positionals.push(token);
      continue;
    }
    if (!allowed.has(token)) {
      throw new Error(`Unknown flag ${token} for ${command}.`);
    }
    if (seen.has(token)) {
      throw new Error(`${token} may only be specified once.`);
    }
    seen.add(token);
    const next = argv[index + 1];
    if (!next || next.startsWith('--')) {
      throw new Error(`${token} needs a value.`);
    }
    index += 1;
    if (token === '--root') parsed.root = next;
    else if (token === '--path') parsed.path = next;
    else if (token === '--type') {
      if (!CODE_KINDS.has(next)) {
        throw new Error('--type is not a code chunk kind.');
      }
      parsed.type = next as CodeKind;
    } else if (token === '--top-k') parsed.topK = integerFlag(token, next);
    else if (token === '--start') parsed.start = integerFlag(token, next);
    else if (token === '--end') parsed.end = integerFlag(token, next);
  }
  if (
    (command === 'build' || command === 'status') &&
    parsed.positionals.length > 0
  ) {
    throw new Error(
      `Unexpected argument ${parsed.positionals[0]} for ${command}.`
    );
  }
  if (
    (command === 'structure' || command === 'expand') &&
    parsed.positionals.length > 1
  ) {
    throw new Error(
      `Unexpected argument ${parsed.positionals[1]} for ${command}.`
    );
  }
  return parsed;
}
