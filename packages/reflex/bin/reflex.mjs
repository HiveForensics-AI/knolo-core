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
    sources: (input.sources ?? []).map((source, index) => ({
      ...source,
      bytes:
        source.bytes === undefined ||
        source.bytes === null ||
        source.bytes === ''
          ? encodeText(source.text, `sources[${index}].text`)
          : decodeBytes(source.bytes, `sources[${index}].bytes`),
    })),
  };
}

// Buffer.from(value, 'base64') skips characters outside the alphabet, so plain
// text or a corrupted string would build a pinned image from the wrong bytes.
// A string must be base64 or base64url with correct padding (or none) that
// encodes back to itself, which also rules out any other character. Only line
// breaks, as in wrapped base64 output, are ignored: spaces would let a plain
// sentence pass as base64. An array of byte values, an array-like object and
// the JSON form of a Buffer, which Buffer.from accepted, still work.
function decodeBytes(value, label) {
  const values = byteValues(value);
  if (values) return Uint8Array.from(values);
  if (typeof value === 'string') {
    const compact = value.replace(/\r?\n/g, '');
    const unpadded = compact.replace(/=+$/, '');
    const padding = compact.length - unpadded.length;
    const paddingOk =
      unpadded.length > 0 &&
      (padding === 0 || padding === (4 - (unpadded.length % 4)) % 4);
    for (const encoding of paddingOk ? ['base64', 'base64url'] : []) {
      const bytes = Buffer.from(compact, encoding);
      if (bytes.toString(encoding).replace(/=+$/, '') === unpadded) {
        return Uint8Array.from(bytes);
      }
    }
  }
  throw new Error(
    `${label} must be base64-encoded bytes or an array of byte values.`
  );
}

// The byte values of an array, of an array-like object ({ length, 0, 1, ... })
// or of the JSON form of a Buffer, or undefined. Like Buffer.from, an object
// with a length is read as array-like before its type is looked at, so
// { type: 'Buffer', data: [65], length: 1, 0: 66 } is still the byte 66. Unlike
// Buffer.from, which stored the value modulo 256 and filled holes with 0,
// every value must be an integer from 0 to 255.
function byteValues(value) {
  if (value === null || typeof value !== 'object') return undefined;
  const { length } = value;
  if (length !== undefined) {
    if (!Number.isInteger(length) || length < 0) return undefined;
    const values = [];
    for (let index = 0; index < length; index += 1) {
      const byte = value[index];
      if (!Number.isInteger(byte) || byte < 0 || byte > 255) return undefined;
      values.push(byte);
    }
    return values;
  }
  if (value.type === 'Buffer' && Array.isArray(value.data)) {
    return byteValues(value.data);
  }
  return undefined;
}

function encodeText(value, label) {
  if (value === undefined || value === null) return new Uint8Array();
  if (typeof value !== 'string') throw new Error(`${label} must be a string.`);
  return new TextEncoder().encode(value);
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
