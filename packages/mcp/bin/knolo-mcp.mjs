#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportKnoloMcpFailure, startKnoloMcpCli } from '../dist/cli.js';

function canonicalPath(filePath) {
  try {
    return fs.realpathSync(filePath);
  } catch {
    return path.resolve(filePath);
  }
}

function isDirectInvocation() {
  const entry = process.argv[1];
  if (typeof entry !== 'string' || entry.length === 0) return false;
  try {
    const entryPath = canonicalPath(entry);
    const selfPath = canonicalPath(fileURLToPath(import.meta.url));
    return process.platform === 'win32'
      ? entryPath.toLowerCase() === selfPath.toLowerCase()
      : entryPath === selfPath;
  } catch {
    return false;
  }
}

function safeFailureMessage(error) {
  try {
    if (
      error instanceof Error &&
      typeof error.message === 'string' &&
      error.message.length > 0
    ) {
      return error.message;
    }
    const text = String(error);
    return text.length > 0 ? text : 'unknown error';
  } catch {
    return 'unknown error';
  }
}

export async function runKnoloMcpBin(options = {}) {
  const start =
    typeof options?.start === 'function' ? options.start : startKnoloMcpCli;
  const reportFailure =
    typeof options?.reportFailure === 'function'
      ? options.reportFailure
      : reportKnoloMcpFailure;
  const proc =
    options?.proc && typeof options.proc === 'object' ? options.proc : process;
  const writeStderr =
    typeof options?.writeStderr === 'function'
      ? options.writeStderr
      : (line) => console.error(line);

  try {
    await start();
  } catch (error) {
    try {
      reportFailure(error);
    } catch (reportError) {
      writeStderr(`knolo-mcp: ${safeFailureMessage(reportError)}`);
    }
    const code = proc.exitCode;
    if (
      typeof code !== 'number' ||
      !Number.isSafeInteger(code) ||
      Object.is(code, -0) ||
      code === 0
    ) {
      proc.exitCode = 1;
    }
  }
}

if (isDirectInvocation()) {
  void runKnoloMcpBin();
}
