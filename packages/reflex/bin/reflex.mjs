#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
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
const MAX_CLI_IMAGE_BYTES = 512 * 1024 * 1024;
const MAX_CLI_JSON_BYTES = 32 * 1024 * 1024;
const READ_CHUNK_BYTES = 65_536;
const FATAL_UTF8 = new TextDecoder('utf-8', { fatal: true });
const OPEN_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

async function readBoundedFile(filePath, maxBytes, label) {
  if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
    throw new Error(`Invalid ${label} path.`);
  }
  const handle = await fs.open(filePath, OPEN_NONBLOCK_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(`${label} must be a regular file.`);
    if (info.size > maxBytes) throw new Error(`${label} exceeds size limit (${maxBytes} bytes).`);
    const chunks = [];
    let total = 0;
    for (;;) {
      const want = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const buf = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(buf, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) throw new Error(`${label} exceeds size limit (${maxBytes} bytes).`);
      chunks.push(buf.subarray(0, bytesRead));
    }
    return new Uint8Array(Buffer.concat(chunks, total));
  } finally {
    await handle.close().catch(() => {});
  }
}

async function readBoundedJson(filePath, label) {
  const bytes = await readBoundedFile(filePath, MAX_CLI_JSON_BYTES, label);
  let text;
  try {
    text = FATAL_UTF8.decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8.`);
  }
  return JSON.parse(text);
}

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
    await readBoundedJson(inputPath, 'Reflex build input')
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
  const bytes = await readBoundedFile(imagePath, MAX_CLI_IMAGE_BYTES, 'Reflex image');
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
  const bytes = await readBoundedFile(imagePath, MAX_CLI_IMAGE_BYTES, 'Reflex image');
  print(api.verifyReflexImageV1(bytes));
}

async function query(args) {
  const { paths } = parseSubcommandArgs(
    args,
    'query <image.knolo> <namespace> <query>',
    { min: 3 }
  );
  const [imagePath, namespace, ...queryParts] = paths;
  const session = await api.openReflexSessionV1(
    await readBoundedFile(imagePath, MAX_CLI_IMAGE_BYTES, 'Reflex image'),
    { namespace }
  );
  print(api.selectReflexContextV1(session, queryParts.join(' ')));
}

async function compare(args) {
  const { paths, flags } = parseSubcommandArgs(
    args,
    'compare <image.knolo> <namespace> <tasks.json> --mock-pass',
    { min: 3, max: 3, allowedFlags: new Set(['--mock-pass', '--mock-fail']) }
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
    await readBoundedFile(imagePath, MAX_CLI_IMAGE_BYTES, 'Reflex image'),
    { namespace }
  );
  const tasks = await readBoundedJson(tasksPath, 'Reflex tasks');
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
  const { paths, flags } = parseSubcommandArgs(
    args,
    'evaluate <image.knolo> <namespace> <tasks.json> --mock-pass',
    { min: 3, max: 3, allowedFlags: new Set(['--mock-pass']) }
  );
  const [imagePath, namespace, tasksPath] = paths;
  if (!flags.has('--mock-pass'))
    throw new Error(
      'evaluate requires explicit --mock-pass for the local smoke adapter.'
    );
  const session = await api.openReflexSessionV1(
    await readBoundedFile(imagePath, MAX_CLI_IMAGE_BYTES, 'Reflex image'),
    { namespace }
  );
  const tasks = await readBoundedJson(tasksPath, 'Reflex tasks');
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
  const observations = await readBoundedJson(paths[0], 'Reflex observations');
  const config = await readBoundedJson(paths[1], 'Reflex calibration config');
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
  { min, max, allowedFlags = new Set() }
) {
  const paths = [];
  const flags = new Set();
  for (const arg of args) {
    if (arg.startsWith('--') || (arg.startsWith('-') && arg.length > 1)) {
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
  return { paths, flags };
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}
function usage(code, message = USAGE) {
  console.error(message);
  process.exit(code);
}
