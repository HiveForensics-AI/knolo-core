#!/usr/bin/env node

import { main } from '../dist/cli.js';

main(process.argv.slice(2))
  .then((code) => {
    if (typeof code === 'number' && Number.isSafeInteger(code) && code !== 0) {
      process.exitCode = code;
    }
  })
  .catch(() => {
    process.exitCode = 1;
  });
