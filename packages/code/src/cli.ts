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

type CodeCommand =
  'build' | 'status' | 'query' | 'structure' | 'expand' | 'mcp';
type CodeFlag =
  '--root' | '--path' | '--type' | '--top-k' | '--start' | '--end';

const ALLOWED_FLAGS = new Map<CodeCommand, ReadonlySet<CodeFlag>>([
  ['build', new Set<CodeFlag>(['--root'])],
  ['status', new Set<CodeFlag>(['--root'])],
  ['query', new Set<CodeFlag>(['--root', '--top-k', '--path', '--type'])],
  ['structure', new Set<CodeFlag>(['--root'])],
  ['expand', new Set<CodeFlag>(['--root', '--start', '--end'])],
  ['mcp', new Set<CodeFlag>()],
]);

const KNOWN_FLAGS = new Set<string>([
  '--root',
  '--path',
  '--type',
  '--top-k',
  '--start',
  '--end',
]);

export async function main(argv: readonly string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    console.error(USAGE);
    return argv.length === 0 ? 1 : 0;
  }
  const [command, ...rest] = argv;
  if (!command || !ALLOWED_FLAGS.has(command as CodeCommand)) {
    const failed: CodeToolFailure = {
      ok: false,
      error: 'CODE_QUERY',
      message: `Unknown command ${command ?? ''}.`,
    };
    console.log(JSON.stringify(failed));
    return 1;
  }
  const typedCommand = command as CodeCommand;
  const parsed = parseArgs(typedCommand, rest);
  if (!parsed.ok) {
    console.log(JSON.stringify(parsed.failure));
    return 1;
  }
  if (typedCommand === 'mcp') {
    if (parsed.args.positionals.length > 0) {
      const failed: CodeToolFailure = {
        ok: false,
        error: 'CODE_QUERY',
        message: `Unexpected positional argument for mcp: ${parsed.args.positionals[0]}.`,
      };
      console.log(JSON.stringify(failed));
      return 1;
    }
    serveStdio(() => createCodeMcpServer());
    console.error('knolo-code: serving stdio');
    return 0;
  }
  try {
    const result = await run(typedCommand, parsed.args);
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
  command: Exclude<CodeCommand, 'mcp'>,
  parsed: ParsedArgs
): Promise<CodeToolResult | CodeToolFailure> {
  if (command === 'build') {
    if (parsed.positionals.length > 0) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: `Unexpected positional argument for build: ${parsed.positionals[0]}.`,
      };
    }
    return codeImageBuild(parsed.root);
  }
  if (command === 'status') {
    if (parsed.positionals.length > 0) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: `Unexpected positional argument for status: ${parsed.positionals[0]}.`,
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
    const target = parsed.positionals[0];
    if (!target) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: 'structure requires a path or symbol.',
      };
    }
    if (parsed.positionals.length > 1) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: `Unexpected positional argument for structure: ${parsed.positionals[1]}.`,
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
    if (parsed.positionals.length > 1) {
      return {
        ok: false,
        error: 'CODE_QUERY',
        message: `Unexpected positional argument for expand: ${parsed.positionals[1]}.`,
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
    message: `Unknown command ${String(command)}.`,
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

type ParseResult =
  { ok: true; args: ParsedArgs } | { ok: false; failure: CodeToolFailure };

function failQuery(message: string): ParseResult {
  return { ok: false, failure: { ok: false, error: 'CODE_QUERY', message } };
}

function parseStrictNonNegativeInt(flag: CodeFlag, raw: string): number | null {
  if (!/^(?:0|[1-9]\d*)$/u.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parseArgs(command: CodeCommand, argv: readonly string[]): ParseResult {
  const allowed = ALLOWED_FLAGS.get(command) ?? new Set<CodeFlag>();
  const seen = new Set<CodeFlag>();
  const parsed: ParsedArgs = { positionals: [] };
  let positionalOnly = false;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (positionalOnly) {
      parsed.positionals.push(token);
      continue;
    }
    if (token === '--') {
      positionalOnly = true;
      continue;
    }
    if (token.startsWith('-') && token !== '-') {
      const eqIndex = token.indexOf('=');
      const flagName = eqIndex === -1 ? token : token.slice(0, eqIndex);
      if (!KNOWN_FLAGS.has(flagName)) {
        return failQuery(`Unknown option ${flagName}.`);
      }
      const flag = flagName as CodeFlag;
      if (!allowed.has(flag)) {
        return failQuery(`Option ${flag} is not supported for ${command}.`);
      }
      if (seen.has(flag)) {
        return failQuery(`Duplicate option ${flag}.`);
      }
      seen.add(flag);

      let value: string | undefined;
      if (eqIndex !== -1) {
        value = token.slice(eqIndex + 1);
      } else {
        value = argv[index + 1];
        if (value === undefined || value.startsWith('-')) {
          return failQuery(`Option ${flag} requires a value.`);
        }
        index += 1;
      }
      if (value.length === 0) {
        return failQuery(`Option ${flag} requires a non-empty value.`);
      }
      if (flag === '--root') {
        parsed.root = value;
      } else if (flag === '--path') {
        parsed.path = value;
      } else if (flag === '--type') {
        parsed.type = value as CodeKind;
      } else if (flag === '--top-k') {
        const num = parseStrictNonNegativeInt(flag, value);
        if (num === null) {
          return failQuery('topK must be an integer from 1 to 20.');
        }
        parsed.topK = num;
      } else if (flag === '--start') {
        const num = parseStrictNonNegativeInt(flag, value);
        if (num === null) {
          return failQuery('start must be a non-negative integer.');
        }
        parsed.start = num;
      } else if (flag === '--end') {
        const num = parseStrictNonNegativeInt(flag, value);
        if (num === null) {
          return failQuery('end must be a non-negative integer.');
        }
        parsed.end = num;
      }
      continue;
    }
    parsed.positionals.push(token);
  }
  return { ok: true, args: parsed };
}
