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

const CODE_KINDS = new Set<CodeKind>([
  'structure',
  'class',
  'method',
  'function',
  'export',
]);

const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;

function failQuery(message: string): CodeToolFailure {
  return {
    ok: false,
    error: 'CODE_QUERY',
    message,
  };
}

function failImage(): CodeToolFailure {
  return {
    ok: false,
    error: 'CODE_IMAGE_FAILED',
    message: 'The code image request failed.',
  };
}

function snapshotArgv(
  argv: unknown
): { ok: true; tokens: string[] } | { ok: false; failure: CodeToolFailure } {
  let isArr = false;
  let len = -1;
  try {
    isArr = Array.isArray(argv);
    if (isArr) {
      len = (argv as unknown[]).length;
    }
  } catch {
    return {
      ok: false,
      failure: failQuery('argv must be an array of strings.'),
    };
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    return {
      ok: false,
      failure: failQuery('argv must be an array of strings.'),
    };
  }
  const arr = argv as unknown[];
  const tokens: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: unknown;
    let present = false;
    let token: unknown;
    try {
      curLen = arr.length;
      present = REFLECT_APPLY(HAS_OWN, arr, [i]) as boolean;
      if (present) token = arr[i];
    } catch {
      return {
        ok: false,
        failure: failQuery('argv must be a dense array of strings.'),
      };
    }
    if (!Object.is(curLen, len) || !present || typeof token !== 'string') {
      return {
        ok: false,
        failure: failQuery('argv must be a dense array of strings.'),
      };
    }
    if (token.includes('\0')) {
      return {
        ok: false,
        failure: failQuery('CLI arguments must not contain NUL bytes.'),
      };
    }
    tokens.push(token);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    return {
      ok: false,
      failure: failQuery('argv must be a dense array of strings.'),
    };
  }
  if (!Object.is(endLen, len)) {
    return {
      ok: false,
      failure: failQuery('argv must be a dense array of strings.'),
    };
  }
  return { ok: true, tokens };
}

function parseStrictNonNegativeInt(raw: string): number | null {
  if (!/^(?:0|[1-9]\d*)$/.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 0 || Object.is(num, -0)) return null;
  return num;
}

export type ParsedCliAction =
  | { kind: 'help'; exitCode: 0 | 1 }
  | { kind: 'error'; failure: CodeToolFailure }
  | { kind: 'command'; command: CodeCommand; args: ParsedArgs };

export type ParsedArgs = {
  root?: string;
  path?: string;
  type?: CodeKind;
  topK?: number;
  start?: number;
  end?: number;
  positionals: string[];
};

export function parseCliArgs(argv: unknown): ParsedCliAction {
  const snapped = snapshotArgv(argv);
  if (!snapped.ok) {
    return { kind: 'error', failure: snapped.failure };
  }
  const tokens = snapped.tokens;
  if (tokens.length === 0) {
    return { kind: 'help', exitCode: 1 };
  }
  const [command, ...rest] = tokens;
  if (command === '--help' || command === '-h') {
    return { kind: 'help', exitCode: 0 };
  }
  if (!command || !ALLOWED_FLAGS.has(command as CodeCommand)) {
    return {
      kind: 'error',
      failure: failQuery(`Unknown command ${command ?? ''}.`),
    };
  }
  const typedCommand = command as CodeCommand;
  const allowed = ALLOWED_FLAGS.get(typedCommand)!;
  const seen = new Set<CodeFlag>();
  const parsed: ParsedArgs = { positionals: [] };
  let afterDoubleDash = false;

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index]!;
    if (afterDoubleDash) {
      parsed.positionals.push(token);
      continue;
    }
    if (token === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (token === '--help' || token === '-h') {
      return { kind: 'help', exitCode: 0 };
    }
    if (token.startsWith('-') && token.length > 1) {
      const eqIndex = token.indexOf('=');
      const hasInline = eqIndex !== -1;
      const flag = hasInline ? token.slice(0, eqIndex) : token;
      if (!KNOWN_FLAGS.has(flag)) {
        return {
          kind: 'error',
          failure: failQuery(`Unknown option ${flag}.`),
        };
      }
      const typedFlag = flag as CodeFlag;
      if (!allowed.has(typedFlag)) {
        return {
          kind: 'error',
          failure: failQuery(
            `Option ${flag} is not supported for ${typedCommand}.`
          ),
        };
      }
      if (seen.has(typedFlag)) {
        return {
          kind: 'error',
          failure: failQuery(`Duplicate option ${flag}.`),
        };
      }
      seen.add(typedFlag);

      let value: string;
      if (hasInline) {
        value = token.slice(eqIndex + 1);
      } else {
        const next = rest[index + 1];
        if (
          next === undefined ||
          next === '--' ||
          next === '--help' ||
          next === '-h' ||
          KNOWN_FLAGS.has(next) ||
          (next.startsWith('--') &&
            next.includes('=') &&
            KNOWN_FLAGS.has(next.slice(0, next.indexOf('='))))
        ) {
          return {
            kind: 'error',
            failure: failQuery(`Option ${flag} requires a value.`),
          };
        }
        value = next;
        index += 1;
      }

      if (value.length === 0) {
        return {
          kind: 'error',
          failure: failQuery(`Option ${flag} requires a non-empty value.`),
        };
      }

      if (typedFlag === '--root') {
        parsed.root = value;
      } else if (typedFlag === '--path') {
        parsed.path = value;
      } else if (typedFlag === '--type') {
        if (!CODE_KINDS.has(value as CodeKind)) {
          return {
            kind: 'error',
            failure: failQuery('type is not a code chunk kind.'),
          };
        }
        parsed.type = value as CodeKind;
      } else if (typedFlag === '--top-k') {
        const num = parseStrictNonNegativeInt(value);
        if (num === null || num < 1 || num > 20) {
          return {
            kind: 'error',
            failure: failQuery('topK must be an integer from 1 to 20.'),
          };
        }
        parsed.topK = num;
      } else if (typedFlag === '--start') {
        const num = parseStrictNonNegativeInt(value);
        if (num === null) {
          return {
            kind: 'error',
            failure: failQuery('start must be a non-negative integer.'),
          };
        }
        parsed.start = num;
      } else if (typedFlag === '--end') {
        const num = parseStrictNonNegativeInt(value);
        if (num === null) {
          return {
            kind: 'error',
            failure: failQuery('end must be a non-negative integer.'),
          };
        }
        parsed.end = num;
      }
      continue;
    }
    parsed.positionals.push(token);
  }

  if (
    parsed.start !== undefined &&
    parsed.end !== undefined &&
    parsed.start > parsed.end
  ) {
    return {
      kind: 'error',
      failure: failQuery('start must be less than or equal to end.'),
    };
  }

  if (
    typedCommand === 'build' ||
    typedCommand === 'status' ||
    typedCommand === 'mcp'
  ) {
    if (parsed.positionals.length > 0) {
      return {
        kind: 'error',
        failure: failQuery(
          `Unexpected positional argument for ${typedCommand}: ${parsed.positionals[0]}.`
        ),
      };
    }
  } else if (typedCommand === 'structure') {
    if (parsed.positionals.length === 0 || !parsed.positionals[0]) {
      return {
        kind: 'error',
        failure: failQuery('structure requires a path or symbol.'),
      };
    }
    if (parsed.positionals.length > 1) {
      return {
        kind: 'error',
        failure: failQuery(
          `Unexpected positional argument for structure: ${parsed.positionals[1]}.`
        ),
      };
    }
  } else if (typedCommand === 'expand') {
    if (parsed.positionals.length === 0 || !parsed.positionals[0]) {
      return {
        kind: 'error',
        failure: failQuery('expand requires a chunk id.'),
      };
    }
    if (parsed.positionals.length > 1) {
      return {
        kind: 'error',
        failure: failQuery(
          `Unexpected positional argument for expand: ${parsed.positionals[1]}.`
        ),
      };
    }
  } else if (typedCommand === 'query') {
    const query = parsed.positionals.join(' ');
    if (query.trim().length === 0) {
      return {
        kind: 'error',
        failure: failQuery('query requires text.'),
      };
    }
  }

  return { kind: 'command', command: typedCommand, args: parsed };
}

export async function main(argv: readonly string[]): Promise<number> {
  const action = parseCliArgs(argv);
  if (action.kind === 'help') {
    console.error(USAGE);
    return action.exitCode;
  }
  if (action.kind === 'error') {
    console.log(JSON.stringify(action.failure));
    return 1;
  }
  if (action.command === 'mcp') {
    try {
      serveStdio(() => createCodeMcpServer());
      console.error('knolo-code: serving stdio');
      return 0;
    } catch {
      console.log(JSON.stringify(failImage()));
      return 1;
    }
  }
  try {
    const result = await run(action.command, action.args);
    console.log(JSON.stringify(result));
    return result.ok ? 0 : 1;
  } catch {
    console.log(JSON.stringify(failImage()));
    return 1;
  }
}

async function run(
  command: Exclude<CodeCommand, 'mcp'>,
  parsed: ParsedArgs
): Promise<CodeToolResult | CodeToolFailure> {
  if (command === 'build') return codeImageBuild(parsed.root);
  if (command === 'status') return codeImageStatus(parsed.root);
  if (command === 'query') {
    const query = parsed.positionals.join(' ');
    if (query.trim().length === 0) {
      return failQuery('query requires text.');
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
      return failQuery('structure requires a path or symbol.');
    }
    return codeImageStructure(target, parsed.root);
  }
  const chunkId = parsed.positionals[0];
  if (!chunkId) {
    return failQuery('expand requires a chunk id.');
  }
  return codeImageExpand({
    root: parsed.root,
    chunkId,
    ...(parsed.start === undefined ? {} : { start: parsed.start }),
    ...(parsed.end === undefined ? {} : { end: parsed.end }),
  });
}
