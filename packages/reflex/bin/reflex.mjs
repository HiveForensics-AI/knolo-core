#!/usr/bin/env node
import fs from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const packageRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const api = await import(
  pathToFileURL(path.join(packageRoot, 'dist/index.js')).href
);
const core = await import('@knolo/core');
const [command, ...args] = process.argv.slice(2);
const USAGE =
  'Usage: reflex <build|inspect|verify|query|compare|evaluate|calibrate> ...';
// An atom that names a locale or a product version is only selected by a
// session that has the same one.
const SCOPE_OPTIONS = new Map([
  ['--locale', 'locale'],
  ['--product-version', 'productVersion'],
]);

try {
  if (command === 'build') await build(args);
  else if (command === 'inspect') await inspect(args);
  else if (command === 'verify') await verify(args);
  else if (command === 'query') await query(args);
  else if (command === 'compare') await compare(args);
  else if (command === 'evaluate') await evaluate(args);
  else if (command === 'calibrate') await calibrate(args);
  else if (command === '--help' || command === '-h' || command === 'help') {
    if (args.length > 0) usage(1);
    console.log(USAGE);
  }
  else usage(1);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

async function build(args) {
  const { paths } = parseSubcommandArgs(
    args,
    'build <input.json> <output.knolo>',
    { min: 2, max: 2 }
  );
  const [inputPath, outputPath] = paths;
  const input = normalizeInput(
    JSON.parse(await fs.readFile(inputPath, 'utf8'))
  );
  const result = api.buildReflexImageV1(input);
  await fs.writeFile(outputPath, result.image.bytes);
  print({
    outputPath,
    bytes: result.image.bytes.length,
    stateRoot: result.image.stateRoot,
    behaviorRoot: result.behaviorRoot,
  });
}

async function inspect(args) {
  const { paths } = parseSubcommandArgs(args, 'inspect <image.knolo>', {
    min: 1,
    max: 1,
  });
  const [imagePath] = paths;
  const bytes = new Uint8Array(await fs.readFile(imagePath));
  const image = core.openKnowledgeImageV5(bytes).materialize();
  print({
    bytes: bytes.length,
    stateRoot: image.stateRoot,
    commitDigest: image.commitDigest,
    objects: image.objects.length,
    events: image.events.length,
    segments: image.segments.length,
  });
}

async function verify(args) {
  const { paths } = parseSubcommandArgs(args, 'verify <image.knolo>', {
    min: 1,
    max: 1,
  });
  const [imagePath] = paths;
  const bytes = new Uint8Array(await fs.readFile(imagePath));
  print(api.verifyReflexImageV1(bytes));
}

async function query(args) {
  const { paths, scope } = parseSubcommandArgs(
    args,
    'query <image.knolo> <namespace> <query> [--locale <locale>] [--product-version <version>]',
    { min: 3, scopeOptions: true }
  );
  const [imagePath, namespace, ...queryParts] = paths;
  const session = await api.openReflexSessionV1(
    new Uint8Array(await fs.readFile(imagePath)),
    { namespace, ...scope }
  );
  print(api.selectReflexContextV1(session, queryParts.join(' ')));
}

async function compare(args) {
  const { paths, flags, scope } = parseSubcommandArgs(
    args,
    'compare <image.knolo> <namespace> <tasks.json> --mock-pass [--locale <locale>] [--product-version <version>]',
    {
      min: 3,
      max: 3,
      allowedFlags: new Set(['--mock-pass', '--mock-fail']),
      scopeOptions: true,
    }
  );
  const [imagePath, namespace, tasksPath] = paths;
  const hasPass = flags.has('--mock-pass');
  const hasFail = flags.has('--mock-fail');
  if (hasPass && hasFail) {
    throw new Error(
      'compare accepts either --mock-pass or --mock-fail, not both.'
    );
  }
  if (!hasPass && !hasFail) {
    throw new Error(
      'compare requires explicit --mock-pass or --mock-fail for the local smoke adapter.'
    );
  }
  const session = await api.openReflexSessionV1(
    new Uint8Array(await fs.readFile(imagePath)),
    { namespace, ...scope }
  );
  const tasks = JSON.parse(await fs.readFile(tasksPath, 'utf8'));
  const failure = hasFail;
  const model = {
    modelId: 'mock',
    revision: failure ? 'mock-fail-v1' : 'mock-pass-v1',
    run: async () => ({ failure }),
  };
  print(
    await api.compareReflexVariantsV1(tasks, [
      { id: 'no-pack', model },
      { id: 'reflex', session, model },
    ])
  );
}

async function evaluate(args) {
  const { paths, flags, scope } = parseSubcommandArgs(
    args,
    'evaluate <image.knolo> <namespace> <tasks.json> --mock-pass [--locale <locale>] [--product-version <version>]',
    {
      min: 3,
      max: 3,
      allowedFlags: new Set(['--mock-pass']),
      scopeOptions: true,
    }
  );
  const [imagePath, namespace, tasksPath] = paths;
  if (!flags.has('--mock-pass'))
    throw new Error(
      'evaluate requires explicit --mock-pass for the local smoke adapter.'
    );
  const session = await api.openReflexSessionV1(
    new Uint8Array(await fs.readFile(imagePath)),
    { namespace, ...scope }
  );
  const tasks = JSON.parse(await fs.readFile(tasksPath, 'utf8'));
  const report = await api.evaluateReflexPolicyV1(session, tasks, {
    modelId: 'mock',
    revision: 'mock-pass-v1',
    run: async () => ({ failure: false }),
  });
  print(report);
}

async function calibrate(args) {
  const { paths } = parseSubcommandArgs(
    args,
    'calibrate <observations.json> <config.json> [output.json]',
    { min: 2, max: 3 }
  );
  const observations = JSON.parse(await fs.readFile(paths[0], 'utf8'));
  const config = JSON.parse(await fs.readFile(paths[1], 'utf8'));
  const result = api.calibrateReflexCapabilityV1(observations, config);
  if (paths[2])
    await fs.writeFile(paths[2], JSON.stringify(result, null, 2) + '\n');
  print(result);
}

function normalizeInput(input) {
  return {
    ...input,
    sources: (input.sources ?? []).map((source) => ({
      ...source,
      bytes: source.bytes
        ? Uint8Array.from(Buffer.from(source.bytes, 'base64'))
        : new TextEncoder().encode(source.text ?? ''),
    })),
  };
}

function parseSubcommandArgs(
  args,
  syntax,
  { min, max, allowedFlags = new Set(), scopeOptions = false }
) {
  const paths = [];
  const flags = new Set();
  const scope = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (scopeOptions && SCOPE_OPTIONS.has(arg)) {
      const value = args[(index += 1)];
      if (!value || value.startsWith('--'))
        throw new Error(`${arg} requires a value.`);
      scope[SCOPE_OPTIONS.get(arg)] = value;
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      if (!allowedFlags.has(arg)) throw new Error(`Unknown option: ${arg}`);
      flags.add(arg);
    } else {
      paths.push(arg);
    }
  }
  if (paths.length < min) usage(1, `Usage: reflex ${syntax}`);
  if (max !== undefined && paths.length > max) {
    throw new Error(`Unexpected argument: ${paths[max]}`);
  }
  return { paths, flags, scope };
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}
function usage(code, message = USAGE) {
  console.error(message);
  process.exit(code);
}
