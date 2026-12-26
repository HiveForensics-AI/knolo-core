#!/usr/bin/env node

import { main } from '../dist/cli.js';

main(process.argv.slice(2))
  .then((code) => {
    if (typeof code === 'number' && Number.isInteger(code)) {
      if (code !== 0) process.exitCode = code;
    } else if (code) {
      process.exitCode = 1;
    }
  })
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    if (message) console.error(message);
    process.exitCode = 1;
  });
