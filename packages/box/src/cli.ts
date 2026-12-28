import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadBoxConfig } from './config.js';
import { BoxError } from './errors.js';
import { boxStatus, buildBox, ensureFresh, verifyBox } from './build.js';
import { exportBox, type BoxExportReport } from './export.js';
import { initBox } from './init.js';
import { launchMcp } from './launch.js';
import { watchBox } from './watch.js';

const USAGE =
  'knolo-box build|status|mcp|init|ensure-fresh|export|verify|watch [--config <file>] [--strict] [--out <dir>] [--license <SPDX>] [--scope <name>] [--allow-private] [--allow-findings] [--root <dir>] [--skills <path>] [--managed-skills <path>] [--memory <path>] [--transcripts <path>] [--files <path>] [--tolerant] [--agent <id>] [--auto-rebuild] [--hub-skills <path>] [--force] [--merge] [--debounce <ms>] [--interval <ms>]';

export async function main(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir()
): Promise<number> {
  const command = argv[0];
  if (!command || command === '--help' || command === '-h') {
    console.error(USAGE);
    return command ? 0 : 1;
  }
  try {
    const parsed = parseCommandArgs(command, argv.slice(1));
    if (parsed.help) {
      console.error(USAGE);
      return 0;
    }
    if (command === 'init') {
      const configPath = parsed.single.get('--config');
      if (!configPath) {
        throw new BoxError('BOX_CONFIG', '--config needs a path.');
      }
      const tolerant = parsed.bool.has('--tolerant');
      const roots = parsed.multi.get('--root') ?? [];
      const result = await initBox({
        configPath,
        roots: roots.length > 0 ? roots : tolerant ? [] : [home],
        skills:
          parsed.single.get('--skills') ?? optionalEnv(env.KNOLO_BOX_SKILLS),
        managedSkills:
          parsed.single.get('--managed-skills') ??
          optionalEnv(env.KNOLO_BOX_MANAGED_SKILLS),
        memory:
          parsed.single.get('--memory') ?? optionalEnv(env.KNOLO_BOX_MEMORY),
        transcripts:
          parsed.single.get('--transcripts') ??
          optionalEnv(env.KNOLO_BOX_TRANSCRIPTS),
        files: parsed.single.get('--files') ?? optionalEnv(env.KNOLO_BOX_FILES),
        home,
        env,
        tolerant,
        agentId: parsed.single.get('--agent'),
        autoRebuild: parsed.bool.has('--auto-rebuild') ? true : undefined,
        hubSkills: parsed.single.get('--hub-skills'),
        force: parsed.bool.has('--force'),
        merge: parsed.bool.has('--merge'),
      });
      for (const line of result.reports) console.error(line);
      console.log(
        JSON.stringify(
          {
            output: result.output,
            grokHome: result.grokHome,
            agents: result.agents,
            ...(result.agentId !== undefined
              ? { agentId: result.agentId }
              : {}),
            ...(result.autoRebuild === true ? { autoRebuild: true } : {}),
            scopes: result.scopes,
          },
          null,
          2
        )
      );
      return 0;
    }
    const config = await loadBoxConfig(
      parsed.single.get('--config'),
      env,
      home
    );
    if (command === 'build') {
      await buildBox(config);
      console.log(JSON.stringify(await boxStatus(config), null, 2));
      return 0;
    }
    if (command === 'status') {
      console.log(JSON.stringify(await boxStatus(config), null, 2));
      return 0;
    }
    if (command === 'verify') {
      const report = await verifyBox(config, {
        strict: parsed.bool.has('--strict'),
      });
      if (report.reason) console.error(`knolo-box: ${report.reason}`);
      console.log(JSON.stringify(report, null, 2));
      return report.ok ? 0 : 1;
    }
    if (command === 'ensure-fresh') {
      await ensureFresh(config);
      return 0;
    }
    if (command === 'export') {
      const report = await exportBox({
        config,
        out: parsed.single.get('--out'),
        license: parsed.single.get('--license'),
        scopes: parsed.multi.get('--scope') ?? [],
        allowPrivate: parsed.bool.has('--allow-private'),
        allowFindings: parsed.bool.has('--allow-findings'),
      });
      if (!report.ok) {
        console.error(`knolo-box: ${formatExportFailure(report)}`);
      }
      console.log(JSON.stringify(report, null, 2));
      return report.ok ? 0 : 1;
    }
    if (command === 'watch') {
      const debounceMs = parsed.ms.get('--debounce');
      const intervalMs = parsed.ms.get('--interval');
      const controller = new AbortController();
      const stop = () => controller.abort();
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
      try {
        await watchBox(config, {
          debounceMs,
          intervalMs,
          signal: controller.signal,
          onLog: (line) => console.error(`knolo-box watch: ${line}`),
          onRebuild: (event) => console.log(JSON.stringify(event)),
        });
      } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
      }
      return 0;
    }
    if (command === 'mcp') {
      const configPath = path.join(config.output, 'knolo-mcp.json');
      await assertMcpConfig(configPath);
      return await launchMcp(configPath);
    }
    throw new BoxError('BOX_CONFIG', `Unknown command ${command}.`);
  } catch (error) {
    const message =
      error instanceof BoxError
        ? `${error.code}: ${error.message}`
        : error instanceof Error
          ? error.message
          : 'unknown error';
    console.error(`knolo-box: ${message}`);
    return 1;
  }
}

async function assertMcpConfig(configPath: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      (await readFile(configPath, 'utf8')).replace(/^\uFEFF/, '')
    );
  } catch {
    throw new BoxError(
      'BOX_CONFIG',
      'No images were built. Add a scope with text, then run knolo-box build.'
    );
  }
  const mounts =
    parsed && typeof parsed === 'object'
      ? (parsed as { mounts?: unknown }).mounts
      : undefined;
  if (!Array.isArray(mounts) || mounts.length === 0) {
    throw new BoxError(
      'BOX_CONFIG',
      'No images were built. Add a scope with text, then run knolo-box build.'
    );
  }
}

type CommandSpec = {
  single: ReadonlySet<string>;
  multi: ReadonlySet<string>;
  ms: ReadonlySet<string>;
  bool: ReadonlySet<string>;
};

type ParsedCommandArgs = {
  single: Map<string, string>;
  multi: Map<string, string[]>;
  ms: Map<string, number>;
  bool: Set<string>;
  help: boolean;
};

const VALUE_FLAGS = new Set(['--license', '--agent', '--scope']);

const COMMAND_SPECS = new Map<string, CommandSpec>([
  [
    'init',
    {
      single: new Set([
        '--config',
        '--skills',
        '--managed-skills',
        '--memory',
        '--transcripts',
        '--files',
        '--agent',
        '--hub-skills',
      ]),
      multi: new Set(['--root']),
      ms: new Set(),
      bool: new Set(['--tolerant', '--auto-rebuild', '--force', '--merge']),
    },
  ],
  [
    'build',
    {
      single: new Set(['--config']),
      multi: new Set(),
      ms: new Set(),
      bool: new Set(),
    },
  ],
  [
    'status',
    {
      single: new Set(['--config']),
      multi: new Set(),
      ms: new Set(),
      bool: new Set(),
    },
  ],
  [
    'verify',
    {
      single: new Set(['--config']),
      multi: new Set(),
      ms: new Set(),
      bool: new Set(['--strict']),
    },
  ],
  [
    'ensure-fresh',
    {
      single: new Set(['--config']),
      multi: new Set(),
      ms: new Set(),
      bool: new Set(),
    },
  ],
  [
    'export',
    {
      single: new Set(['--config', '--out', '--license']),
      multi: new Set(['--scope']),
      ms: new Set(),
      bool: new Set(['--allow-private', '--allow-findings']),
    },
  ],
  [
    'watch',
    {
      single: new Set(['--config']),
      multi: new Set(),
      ms: new Set(['--debounce', '--interval']),
      bool: new Set(),
    },
  ],
  [
    'mcp',
    {
      single: new Set(['--config']),
      multi: new Set(),
      ms: new Set(),
      bool: new Set(),
    },
  ],
]);

function parseCommandArgs(
  command: string,
  rest: readonly string[]
): ParsedCommandArgs {
  const spec = COMMAND_SPECS.get(command);
  if (!spec) {
    throw new BoxError('BOX_CONFIG', `Unknown command ${command}.`);
  }
  const single = new Map<string, string>();
  const multi = new Map<string, string[]>();
  const ms = new Map<string, number>();
  const bool = new Set<string>();
  let help = false;

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index]!;
    if (token === '--help' || token === '-h') {
      help = true;
      continue;
    }
    if (spec.bool.has(token)) {
      bool.add(token);
      continue;
    }
    if (spec.single.has(token)) {
      if (single.has(token)) {
        const noun = VALUE_FLAGS.has(token) ? 'value' : 'path';
        throw new BoxError('BOX_CONFIG', `${token} accepts one ${noun}.`);
      }
      const value = rest[index + 1];
      if (!value || value.startsWith('--')) {
        const noun = VALUE_FLAGS.has(token) ? 'value' : 'path';
        throw new BoxError('BOX_CONFIG', `${token} needs a ${noun}.`);
      }
      single.set(token, value);
      index += 1;
      continue;
    }
    if (spec.multi.has(token)) {
      const value = rest[index + 1];
      if (!value || value.startsWith('--')) {
        const noun = VALUE_FLAGS.has(token) ? 'value' : 'path';
        throw new BoxError('BOX_CONFIG', `${token} needs a ${noun}.`);
      }
      const existing = multi.get(token);
      if (existing) {
        existing.push(value);
      } else {
        multi.set(token, [value]);
      }
      index += 1;
      continue;
    }
    if (spec.ms.has(token)) {
      if (ms.has(token)) {
        throw new BoxError('BOX_CONFIG', `${token} accepts one value.`);
      }
      const value = rest[index + 1];
      if (!value || !/^\d+$/u.test(value)) {
        throw new BoxError(
          'BOX_CONFIG',
          `${token} needs a whole number of milliseconds.`
        );
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed)) {
        throw new BoxError(
          'BOX_CONFIG',
          `${token} needs a whole number of milliseconds.`
        );
      }
      ms.set(token, parsed);
      index += 1;
      continue;
    }
    if (token.startsWith('-')) {
      throw new BoxError(
        'BOX_CONFIG',
        `Unknown option ${token} for ${command}.`
      );
    }
    throw new BoxError(
      'BOX_CONFIG',
      `Unexpected argument ${token} for ${command}.`
    );
  }

  return { single, multi, ms, bool, help };
}

function formatExportFailure(report: BoxExportReport): string {
  const pin = report.findings.find((finding) => finding.code === 'pin');
  if (pin) {
    return `export blocked (${pin.scope}): ${pin.detail}. Nothing was written.`;
  }
  const license = report.findings.find((finding) => finding.code === 'license');
  if (license) {
    return `export blocked: ${license.detail}. Pass a valid SPDX id with --license <SPDX>. Nothing was written.`;
  }
  const priv = report.findings.find(
    (finding) => finding.code === 'private-scope'
  );
  if (priv) {
    return `export blocked: ${priv.detail}. Omit private scopes or pass --allow-private only if sharing is intentional. Nothing was written.`;
  }
  const first = report.findings[0];
  if (first) {
    return `export blocked (${first.code}): ${first.detail}. Remove the flagged content or review before passing --allow-findings. Nothing was written.`;
  }
  return 'export blocked. Check pins.json and --license, then retry. Nothing was written.';
}

function optionalEnv(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
