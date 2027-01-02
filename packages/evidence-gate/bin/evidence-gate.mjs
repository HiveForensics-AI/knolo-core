#!/usr/bin/env node

import {
  closeSync,
  constants as fsConstants,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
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

const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const HAS_OWN = Object.prototype.hasOwnProperty;

function hasOwnProtoKey(root) {
  const stack = [root];
  const seen = new Set();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      if (Array.isArray(current)) {
        for (let i = 0; i < current.length; i += 1) stack.push(current[i]);
        continue;
      }
      if (HAS_OWN.call(current, '__proto__')) return true;
      for (const key of Object.keys(current)) {
        stack.push(current[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

function validateArgsArray(args) {
  let isArr = false;
  try {
    isArr = Array.isArray(args);
  } catch {
    throw new Error('Evidence Gate CLI arguments must be an array of strings.');
  }
  if (!isArr) {
    throw new Error('Evidence Gate CLI arguments must be an array of strings.');
  }
  let len;
  try {
    len = args.length;
  } catch {
    throw new Error('Evidence Gate CLI arguments must be an array of strings.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Evidence Gate CLI arguments must be an array of strings.');
  }
  const out = [];
  try {
    if (len > 0 && (!HAS_OWN.call(args, 0) || !HAS_OWN.call(args, len - 1))) {
      throw new Error('Evidence Gate CLI arguments must not be sparse.');
    }
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(args.length, len)) {
        throw new Error('Evidence Gate CLI arguments mutated during read.');
      }
      if (!HAS_OWN.call(args, i)) {
        throw new Error('Evidence Gate CLI arguments must not be sparse.');
      }
      const item = args[i];
      if (!Object.is(args.length, len)) {
        throw new Error('Evidence Gate CLI arguments mutated during read.');
      }
      if (
        typeof item !== 'string' ||
        item.includes('\0') ||
        LONE_SURROGATE.test(item)
      ) {
        throw new Error(
          'Evidence Gate CLI arguments must be valid strings without NUL bytes or lone surrogates.'
        );
      }
      out.push(item);
    }
    if (!Object.is(args.length, len)) {
      throw new Error('Evidence Gate CLI arguments mutated during read.');
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith('Evidence Gate CLI arguments')
    ) {
      throw error;
    }
    throw new Error('Evidence Gate CLI arguments must be an array of strings.');
  }
  return out;
}

function parseArgs(args) {
  const positional = [];
  const flags = Object.create(null);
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
      if (!value || value.trim().length === 0 || value.startsWith('--'))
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

function readJson(file) {
  const parsed = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file))
  );
  if (hasOwnProtoKey(parsed)) {
    throw new Error(
      'Evidence Gate JSON input must not contain __proto__ keys.'
    );
  }
  return parsed;
}

function readRequest(file, image) {
  const request = readJson(file);
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new Error('Evidence Gate request JSON must be an object.');
  }
  return { ...request, image };
}

function readResult(file) {
  const result = readJson(file);
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('Evidence Gate result JSON must be an object.');
  }
  return result;
}

function writeOrPrint(value, out) {
  const json = JSON.stringify(value, null, 2);
  if (out) {
    const target = path.resolve(process.cwd(), out);
    if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Refusing to write through symbolic link: ${out}.`);
    }
    const noFollow = fsConstants.O_NOFOLLOW ?? 0;
    let fd;
    try {
      fd = openSync(
        target,
        fsConstants.O_WRONLY |
          fsConstants.O_CREAT |
          fsConstants.O_TRUNC |
          noFollow,
        0o666
      );
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'ELOOP') {
        throw new Error(`Refusing to write through symbolic link: ${out}.`);
      }
      throw error;
    }
    try {
      writeFileSync(fd, `${json}\n`);
    } finally {
      closeSync(fd);
    }
  } else console.log(json);
}

export function runEvidenceGate(args) {
  const safeArgs = validateArgsArray(args);
  const { positional, flags, help, repeated } = parseArgs(safeArgs);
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
  const image = Uint8Array.from(readFileSync(required(flags, 'image')));
  const request = readRequest(required(flags, 'request'), image);
  let output;
  if (command === 'check') {
    output = { value: evaluateEvidenceGateV1(request), out: flags.out };
  } else {
    const result = readResult(required(flags, 'result'));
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
