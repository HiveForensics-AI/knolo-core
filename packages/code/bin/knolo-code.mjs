#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../dist/cli.js';

export async function runCli(
  argv = process.argv.slice(2),
  runMain = main,
  writeErr = (chunk) => process.stderr.write(chunk)
) {
  try {
    const code = await runMain(argv);
    return code ? code : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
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
