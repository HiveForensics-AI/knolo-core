#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../dist/cli.js';

function formatErrorMessage(error) {
  try {
    if (error instanceof Error) {
      const msg = error.message;
      return typeof msg === 'string' ? msg : String(msg);
    }
  } catch {
    return 'Unexpected error';
  }
  try {
    return String(error);
  } catch {
    return 'Unexpected error';
  }
}

export async function runCli(
  argv = process.argv.slice(2),
  runMain = main,
  writeErr = (chunk) => process.stderr.write(chunk)
) {
  try {
    const code = await runMain(argv);
    if (typeof code === 'number') {
      return Number.isSafeInteger(code) && !Object.is(code, -0) ? code : 1;
    }
    return code ? 1 : 0;
  } catch (error) {
    const message = formatErrorMessage(error);
    if (message) {
      writeErr(`knolo-code: ${message}\n`);
    }
    return 1;
  }
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  const selfPath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(process.argv[1]) === realpathSync(selfPath);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(selfPath);
  }
}

if (isDirectExecution()) {
  runCli().then((code) => {
    if (code) process.exitCode = code;
  });
}
