#!/usr/bin/env node

import { types as nodeUtilTypes } from 'node:util';
import { main } from '../dist/cli.js';

function formatRejectionMessage(error) {
  if (typeof error === 'string') {
    const trimmed = error.trim();
    return trimmed || 'unknown error';
  }
  if (error && typeof error === 'object') {
    try {
      if (error instanceof Error || nodeUtilTypes.isNativeError(error)) {
        const msg = error.message;
        if (typeof msg === 'string' && msg.trim()) {
          return msg.trim();
        }
        return 'unknown error';
      }
    } catch {
      return 'unknown error';
    }
  }
  return 'unknown error';
}

main(process.argv.slice(2))
  .then((code) => {
    if (code) process.exitCode = code;
  })
  .catch((error) => {
    console.error(`knolo-box: ${formatRejectionMessage(error)}`);
    process.exitCode = 1;
  });
