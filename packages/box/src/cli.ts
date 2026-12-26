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

type CommandArgSpec = {
  boolFlags: ReadonlySet<string>;
  valueFlags: ReadonlySet<string>;
  msFlags?: ReadonlySet<string>;
};

const COMMAND_ARG_SPECS: Readonly<Record<string, CommandArgSpec>> = {
  init: {
    boolFlags: new Set(['--tolerant', '--auto-rebuild', '--force', '--merge']),
    valueFlags: new Set([
      '--config',
      '--root',
      '--skills',
      '--managed-skills',
      '--memory',
      '--transcripts',
      '--files',
      '--agent',
      '--hub-skills',
    ]),
  },
  build: {
    boolFlags: new Set(),
    valueFlags: new Set(['--config']),
  },
  status: {
    boolFlags: new Set(),
    valueFlags: new Set(['--config']),
  },
  verify: {
    boolFlags: new Set(['--strict']),
    valueFlags: new Set(['--config']),
  },
  'ensure-fresh': {
    boolFlags: new Set(),
    valueFlags: new Set(['--config']),
  },
  export: {
    boolFlags: new Set(['--allow-private', '--allow-findings']),
    valueFlags: new Set(['--config', '--out', '--license', '--scope']),
  },
  watch: {
    boolFlags: new Set(),
    valueFlags: new Set(['--config', '--debounce', '--interval']),
    msFlags: new Set(['--debounce', '--interval']),
  },
  mcp: {
    boolFlags: new Set(),
    valueFlags: new Set(['--config']),
  },
};

function validateCommandArgs(
  command: string,
  argv: readonly string[]
): 'ok' | 'help' {
  const spec = Object.prototype.hasOwnProperty.call(COMMAND_ARG_SPECS, command)
    ? COMMAND_ARG_SPECS[command]
    : undefined;
  if (!spec) {
    throw new BoxError('BOX_CONFIG', `Unknown command ${command}.`);
  }
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--help' || arg === '-h') {
      return 'help';
    }
    if (spec.boolFlags.has(arg)) continue;
    if (spec.valueFlags.has(arg)) {
      const next = argv[index + 1];
      if (next === undefined) return 'ok';
      if (spec.msFlags?.has(arg)) {
        index += 1;
        continue;
      }
      if (next.startsWith('--')) return 'ok';
      index += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new BoxError('BOX_CONFIG', `Unknown flag ${arg} for ${command}.`);
    }
    throw new BoxError(
      'BOX_CONFIG',
      `Unexpected argument ${arg} for ${command}.`
    );
  }
  return 'ok';
}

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
    if (validateCommandArgs(command, argv) === 'help') {
      console.error(USAGE);
      return 0;
    }
    if (command === 'init') {
      const configPath = flag(argv, '--config');
      if (!configPath) {
        throw new BoxError('BOX_CONFIG', '--config needs a path.');
      }
      const tolerant = argv.includes('--tolerant');
      const roots = flags(argv, '--root');
      const result = await initBox({
        configPath,
        roots: roots.length > 0 ? roots : tolerant ? [] : [home],
        skills: flag(argv, '--skills') ?? optionalEnv(env.KNOLO_BOX_SKILLS),
        managedSkills:
          flag(argv, '--managed-skills') ??
          optionalEnv(env.KNOLO_BOX_MANAGED_SKILLS),
        memory: flag(argv, '--memory') ?? optionalEnv(env.KNOLO_BOX_MEMORY),
        transcripts:
          flag(argv, '--transcripts') ?? optionalEnv(env.KNOLO_BOX_TRANSCRIPTS),
        files: flag(argv, '--files') ?? optionalEnv(env.KNOLO_BOX_FILES),
        home,
        env,
        tolerant,
        agentId: flag(argv, '--agent'),
        autoRebuild: argv.includes('--auto-rebuild') ? true : undefined,
        hubSkills: flag(argv, '--hub-skills'),
        force: argv.includes('--force'),
        merge: argv.includes('--merge'),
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
    const config = await loadBoxConfig(flag(argv, '--config'), env, home);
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
        strict: argv.includes('--strict'),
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
        out: flag(argv, '--out'),
        license: flag(argv, '--license'),
        scopes: flags(argv, '--scope'),
        allowPrivate: argv.includes('--allow-private'),
        allowFindings: argv.includes('--allow-findings'),
      });
      if (!report.ok) {
        console.error(`knolo-box: ${formatExportFailure(report)}`);
      }
      console.log(JSON.stringify(report, null, 2));
      return report.ok ? 0 : 1;
    }
    if (command === 'watch') {
      const debounceMs = msFlag(argv, '--debounce');
      const intervalMs = msFlag(argv, '--interval');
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

function flag(argv: readonly string[], name: string): string | undefined {
  const values = flags(argv, name);
  if (values.length > 1) {
    throw new BoxError('BOX_CONFIG', `${name} accepts one path.`);
  }
  return values[0];
}

function flags(argv: readonly string[], name: string): string[] {
  const values: string[] = [];
  for (let index = 1; index < argv.length; index += 1) {
    if (argv[index] !== name) continue;
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new BoxError('BOX_CONFIG', `${name} needs a path.`);
    }
    values.push(value);
    index += 1;
  }
  return values;
}

function msFlag(argv: readonly string[], name: string): number | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  if (argv.indexOf(name, index + 1) !== -1) {
    throw new BoxError('BOX_CONFIG', `${name} accepts one value.`);
  }
  const value = argv[index + 1];
  if (!value || !/^\d+$/u.test(value)) {
    throw new BoxError(
      'BOX_CONFIG',
      `${name} needs a whole number of milliseconds.`
    );
  }
  return Number(value);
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
