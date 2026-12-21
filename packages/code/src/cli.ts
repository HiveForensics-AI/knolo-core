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
        message: `Unexpected argument "${rest[0]}" for mcp.`,
      };
      console.log(JSON.stringify(failed));
      return 1;
    }
    serveStdio(() => createCodeMcpServer());
    console.error('knolo-code: serving stdio');
    return 0;
  }
  const parsed = parseArgs(command ?? '', rest);
  if ('error' in parsed) {
    console.log(JSON.stringify(parsed));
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
  if (command === 'build') {
    if (parsed.positionals.length > 0) {
      return queryError(`Unexpected argument "${parsed.positionals[0]}".`);
    }
    return codeImageBuild(parsed.root);
  }
  if (command === 'status') {
    if (parsed.positionals.length > 0) {
      return queryError(`Unexpected argument "${parsed.positionals[0]}".`);
    }
    return codeImageStatus(parsed.root);
  }
  if (command === 'query') {
    const query = parsed.positionals.join(' ');
    if (!query) {
      return queryError('query requires text.');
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
      return queryError('structure requires a path or symbol.');
    }
    if (parsed.positionals.length > 1) {
      return queryError(`Unexpected argument "${parsed.positionals[1]}".`);
    }
    return codeImageStructure(target, parsed.root);
  }
  if (command === 'expand') {
    const chunkId = parsed.positionals[0];
    if (!chunkId) {
      return queryError('expand requires a chunk id.');
    }
    if (parsed.positionals.length > 1) {
      return queryError(`Unexpected argument "${parsed.positionals[1]}".`);
    }
    return codeImageExpand({
      root: parsed.root,
      chunkId,
      ...(parsed.start === undefined ? {} : { start: parsed.start }),
      ...(parsed.end === undefined ? {} : { end: parsed.end }),
    });
  }
  return queryError(`Unknown command ${command}.`);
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

const KNOWN_VALUE_FLAGS = new Set([
  '--root',
  '--path',
  '--type',
  '--top-k',
  '--start',
  '--end',
]);

const SUBCOMMAND_FLAGS = new Map<string, Set<string>>([
  ['build', new Set(['--root'])],
  ['status', new Set(['--root'])],
  ['query', new Set(['--root', '--top-k', '--path', '--type'])],
  ['structure', new Set(['--root'])],
  ['expand', new Set(['--root', '--start', '--end'])],
]);

function queryError(message: string): CodeToolFailure {
  return { ok: false, error: 'CODE_QUERY', message };
}

function parsePositiveInt(raw: string, flag: string): number | CodeToolFailure {
  if (!/^[1-9]\d*$/.test(raw)) {
    return queryError(`${flag} must be a positive integer.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    return queryError(`${flag} must be a positive integer.`);
  }
  return value;
}

function parseArgs(
  command: string,
  argv: readonly string[]
): ParsedArgs | CodeToolFailure {
  const allowed = SUBCOMMAND_FLAGS.get(command);
  if (!allowed) {
    return queryError(`Unknown command ${command}.`);
  }
  const parsed: ParsedArgs = { positionals: [] };
  const seen = new Set<string>();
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
    if (KNOWN_VALUE_FLAGS.has(token)) {
      if (!allowed.has(token)) {
        return queryError(`Unknown option ${token} for ${command}.`);
      }
      const next = argv[index + 1];
      if (next === undefined || next === '' || next.startsWith('--')) {
        return queryError(`Missing value for ${token}.`);
      }
      if (seen.has(token)) {
        return queryError(`Duplicate option ${token}.`);
      }
      seen.add(token);
      index += 1;
      if (token === '--root') parsed.root = next;
      else if (token === '--path') parsed.path = next;
      else if (token === '--type') parsed.type = next as CodeKind;
      else if (token === '--top-k') {
        const value = parsePositiveInt(next, '--top-k');
        if (typeof value !== 'number') return value;
        parsed.topK = value;
      } else if (token === '--start') {
        const value = parsePositiveInt(next, '--start');
        if (typeof value !== 'number') return value;
        parsed.start = value;
      } else if (token === '--end') {
        const value = parsePositiveInt(next, '--end');
        if (typeof value !== 'number') return value;
        parsed.end = value;
      }
      continue;
    }
    if (token.startsWith('-')) {
      return queryError(`Unknown option ${token}.`);
    }
    parsed.positionals.push(token);
  }
  return parsed;
}
