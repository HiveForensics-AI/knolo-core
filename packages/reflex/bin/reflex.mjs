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
const STRICT_BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });
const UTF8_ENCODER = new TextEncoder();

const [command, ...args] = process.argv.slice(2);
const USAGE =
  'Usage: reflex <build|inspect|verify|query|compare|evaluate|calibrate> ...';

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
  } else usage(1);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

function hasOwnProtoKey(root) {
  const stack = [root];
  const seen = new WeakSet();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i += 1) {
        if (HAS_OWN(current, i)) stack.push(current[i]);
      }
      continue;
    }
    if (HAS_OWN(current, '__proto__')) return true;
    for (const key of Object.keys(current)) {
      stack.push(current[key]);
    }
  }
  return false;
}

async function readJsonFile(filePath, label) {
  const raw = await fs.readFile(filePath);
  const text = UTF8_FATAL_DECODER.decode(raw);
  const parsed = JSON.parse(text);
  if (hasOwnProtoKey(parsed)) {
    throw new Error(`${label} JSON must not contain __proto__ keys.`);
  }
  return parsed;
}

async function build(args) {
  const { paths } = parseSubcommandArgs(
    args,
    'build <input.json> <output.knolo>',
    { min: 2, max: 2 }
  );
  const [inputPath, outputPath] = paths;
  const input = normalizeInput(await readJsonFile(inputPath, 'build input'));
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
  const { paths } = parseSubcommandArgs(
    args,
    'query <image.knolo> <namespace> <query>',
    { min: 3 }
  );
  const [imagePath, namespace, ...queryParts] = paths;
  const session = await api.openReflexSessionV1(
    new Uint8Array(await fs.readFile(imagePath)),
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
    new Uint8Array(await fs.readFile(imagePath)),
    { namespace }
  );
  const tasks = await readJsonFile(tasksPath, 'compare tasks');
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
    new Uint8Array(await fs.readFile(imagePath)),
    { namespace }
  );
  const tasks = await readJsonFile(tasksPath, 'evaluate tasks');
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
  const observations = await readJsonFile(paths[0], 'calibrate observations');
  const config = await readJsonFile(paths[1], 'calibrate config');
  const result = api.calibrateReflexCapabilityV1(observations, config);
  if (paths[2])
    await fs.writeFile(paths[2], JSON.stringify(result, null, 2) + '\n');
  print(result);
}

function decodeStrictBase64(value) {
  if (typeof value !== 'string') {
    throw new Error('Reflex build source bytes must be a base64 string.');
  }
  const compact = value.replace(/\s+/g, '');
  if (!STRICT_BASE64.test(compact)) {
    throw new Error('Reflex build source bytes must be valid base64.');
  }
  const decoded = Uint8Array.from(Buffer.from(compact, 'base64'));
  if (Buffer.from(decoded).toString('base64') !== compact) {
    throw new Error('Reflex build source bytes must be canonical base64.');
  }
  return decoded;
}

function normalizeInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Reflex build input JSON must be an object.');
  }
  const rawSources = HAS_OWN(input, 'sources') ? input.sources : [];
  if (!Array.isArray(rawSources)) {
    throw new Error('Reflex build input sources must be an array.');
  }
  const sources = [];
  for (let i = 0; i < rawSources.length; i += 1) {
    if (!HAS_OWN(rawSources, i)) {
      throw new Error('Reflex build source entry must be an object.');
    }
    const source = rawSources[i];
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      throw new Error('Reflex build source entry must be an object.');
    }
    const hasBytes = HAS_OWN(source, 'bytes') && source.bytes !== undefined;
    const hasText = HAS_OWN(source, 'text') && source.text !== undefined;
    if (hasBytes && hasText) {
      throw new Error(
        'Reflex build source cannot specify both bytes and text.'
      );
    }
    if (hasBytes) {
      sources.push({ ...source, bytes: decodeStrictBase64(source.bytes) });
      continue;
    }
    const text = hasText ? source.text : '';
    if (typeof text !== 'string') {
      throw new Error('Reflex build source text must be a string.');
    }
    sources.push({ ...source, bytes: UTF8_ENCODER.encode(text) });
  }
  return { ...input, sources };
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
      if (flags.has(arg)) throw new Error(`Duplicate option: ${arg}`);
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
