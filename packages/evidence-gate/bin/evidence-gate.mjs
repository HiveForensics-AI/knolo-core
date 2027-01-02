#!/usr/bin/env node

import { closeSync, constants as fsConstants, fstatSync, openSync, readSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  evaluateEvidenceGateV1,
  explainEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

function usage() {
  console.log(`Evidence Gate CLI

Usage:
  evidence-gate check --image <image.v5> --request <request.json> [--out <result.json>]
  evidence-gate explain --image <image.v5> --request <request.json> --result <result.json>
  evidence-gate help | --help | -h

The request JSON contains principal, policy, and structured claims. The image
is supplied separately and is always verified from its bytes.`);
}

function parseArgs(args) {
  const positional = [];
  const flags = {};
  let help = false;
  let repeated;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (
      arg === '--image' ||
      arg === '--request' ||
      arg === '--result' ||
      arg === '--out'
    ) {
      const value = args[++i];
      // A following option is not a value: `--out --result` must not write
      // the result to a file named "--result".
      if (!value || value.startsWith('--'))
        throw new Error(`${arg} requires a value.`);
      // The last of two values would silently win. Report it only after the
      // checks that already existed, so their errors keep their order.
      if (repeated === undefined && Object.hasOwn(flags, arg.slice(2)))
        repeated = arg;
      flags[arg.slice(2)] = value;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags, help, repeated };
}

function required(flags, name) {
  if (!flags[name]) throw new Error(`--${name} is required.`);
  return path.resolve(process.cwd(), flags[name]);
}

const MAX_JSON_BYTES = 16 * 1024 * 1024;
const MAX_IMAGE_BYTES = 512 * 1024 * 1024;
const READ_CHUNK_BYTES = 65_536;
const OPEN_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

function readBoundedRegularFileSync(file, maxBytes, label) {
  const fd = openSync(file, OPEN_NONBLOCK_RDONLY);
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) {
      throw new Error(`Evidence Gate ${label} must be a regular file.`);
    }
    if (info.size > maxBytes) {
      throw new Error(`Evidence Gate ${label} exceeds maximum size (${maxBytes} bytes).`);
    }
    const chunks = [];
    let total = 0;
    for (;;) {
      const want = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const buf = Buffer.allocUnsafe(want);
      const bytesRead = readSync(fd, buf, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(`Evidence Gate ${label} exceeds maximum size (${maxBytes} bytes).`);
      }
      chunks.push(bytesRead === want ? buf : buf.subarray(0, bytesRead));
    }
    return Buffer.concat(chunks, total);
  } finally {
    closeSync(fd);
  }
}

function readJson(file) {
  const bytes = readBoundedRegularFileSync(file, MAX_JSON_BYTES, 'JSON file');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

function readRequest(file, image) {
  const request = readJson(file);
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new Error('Evidence Gate request JSON must be an object.');
  }
  return { ...request, image };
}

function writeOrPrint(value, out) {
  const json = JSON.stringify(value, null, 2);
  if (out) writeFileSync(path.resolve(process.cwd(), out), `${json}\n`);
  else console.log(json);
}

export function runEvidenceGate(args) {
  const { positional, flags, help, repeated } = parseArgs(args);
  const command = positional[0];
  if (!command) {
    if (help || Object.keys(flags).length === 0) return { help: true };
    throw new Error('Missing command. Expected check, explain, or help.');
  }
  if (command === 'help') {
    if (positional.length > 1)
      throw new Error(`Unexpected argument: ${positional[1]}.`);
    if (Object.keys(flags).length > 0)
      throw new Error('help does not accept options.');
    return { help: true };
  }
  if (command !== 'check' && command !== 'explain')
    throw new Error(`Unknown command: ${command}.`);
  if (help) {
    if (positional.length > 1)
      throw new Error(`Unexpected argument: ${positional[1]}.`);
    return { help: true };
  }
  const image = new Uint8Array(readBoundedRegularFileSync(required(flags, 'image'), MAX_IMAGE_BYTES, 'image'));
  const request = readRequest(required(flags, 'request'), image);
  let output;
  if (command === 'check') {
    output = { value: evaluateEvidenceGateV1(request), out: flags.out };
  } else {
    const result = readJson(required(flags, 'result'));
    verifyEvidenceGateV1(result, request);
    output = { value: explainEvidenceGateV1(result, request), out: flags.out };
  }
  // These would be ignored: a flag given twice, `check --result` and a second
  // command argument. They are rejected only once the command has passed every
  // check it had before the output is written, so an existing error is still
  // reported first. Only a failure to write --out is now reported after them.
  if (repeated !== undefined)
    throw new Error(`${repeated} was given more than once.`);
  if (command === 'check' && flags.result !== undefined)
    throw new Error('--result is only valid for explain.');
  if (positional.length > 1)
    throw new Error(`Unexpected argument: ${positional[1]}.`);
  return output;
}

async function main() {
  const output = runEvidenceGate(process.argv.slice(2));
  if (output.help) usage();
  else writeOrPrint(output.value, output.out);
}

// npm starts bins through a link in node_modules/.bin, so argv[1] can name a
// link to this file. Compare resolved paths, as Node does for the main module.
function isEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isEntrypoint())
  main().catch((error) => {
    console.error(
      `evidence-gate: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
  });
