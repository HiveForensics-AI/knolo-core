#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { ingestPdf } from '../dist/index.js';

function usage() {
  return `Usage: knolo-ingest-pdf extract <file.pdf>

Reads a local text-layer PDF and prints source records with locators.
OCR is not bundled. Pages with no text layer are marked needsOcr.`;
}

const [command, file] = process.argv.slice(2);
if (command === 'help' || command === '--help' || command === '-h') {
  console.log(usage());
  process.exit(0);
}
if (command !== 'extract' || !file) {
  console.error(usage());
  process.exit(1);
}

const bytes = readFileSync(file);
const result = await ingestPdf(bytes);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
