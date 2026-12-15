#!/usr/bin/env node

import { main } from '../dist/cli.js';

main(process.argv.slice(2))
  .then((code) => {
    if (code) process.exitCode = code;
  })
  .catch((error) => {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string' && error.trim()
          ? error.trim()
          : 'unknown error';
    console.error(`knolo-box: ${message || 'unknown error'}`);
    process.exitCode = 1;
  });
