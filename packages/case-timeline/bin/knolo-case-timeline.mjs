#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildCaseTimeline,
  exportCaseTimeline,
  riverbendGappedPdf,
  syntheticFixtures,
  verifyCaseTimelineExport,
} from '../dist/index.js';

function usage() {
  return `Usage:
  knolo-case-timeline demo [--out <dir>]
  knolo-case-timeline run --out <dir> <statement.pdf> [...]
  knolo-case-timeline verify --export <dir>

demo builds synthetic Riverbend and Northstar statements, plus a gapped
Riverbend statement, then writes a cited timeline export and verifies it.
A receipt proves integrity, not truth.`;
}

function flagValue(args, name) {
  const index = args.indexOf(name);
  if (index < 0) return null;
  const value = args[index + 1];
  if (!value || value.startsWith('--'))
    throw new Error(`${name} requires a value.`);
  return value;
}

async function writeExport(dir, pdfs) {
  mkdirSync(dir, { recursive: true });
  const build = await buildCaseTimeline(pdfs);
  const exported = exportCaseTimeline(build);
  writeFileSync(path.join(dir, 'knowledge.v5'), build.image.bytes);
  writeFileSync(
    path.join(dir, 'timeline-export.json'),
    `${JSON.stringify(exported, null, 2)}\n`
  );
  verifyCaseTimelineExport(exported);
  return { build, exported };
}

const args = process.argv.slice(2);
const command = args[0];
if (command === 'help' || command === '--help' || command === '-h') {
  console.log(usage());
  process.exit(0);
}

if (command === 'demo') {
  const out =
    flagValue(args, '--out') ?? path.join(process.cwd(), 'case-timeline-demo');
  const fixtures = syntheticFixtures();
  const pdfDir = path.join(out, 'fixtures');
  mkdirSync(pdfDir, { recursive: true });
  const pdfs = [];
  for (const fixture of fixtures) {
    const file = path.join(pdfDir, `${fixture.name}.pdf`);
    writeFileSync(file, fixture.pdf);
    pdfs.push(fixture.pdf);
  }
  const gapped = riverbendGappedPdf();
  writeFileSync(path.join(pdfDir, 'riverbend-gapped.pdf'), gapped);
  pdfs.push(gapped);
  const { exported } = await writeExport(out, pdfs);
  console.log(
    JSON.stringify(
      {
        out,
        transactions: exported.timeline.length,
        gaps: exported.gaps,
        stateRoot: exported.stateRoot,
        manifestRoot: exported.manifestRoot,
        caveat: exported.caveat,
      },
      null,
      2
    )
  );
} else if (command === 'run') {
  const out = flagValue(args, '--out');
  const files = args.filter(
    (arg, index) =>
      arg !== 'run' && arg !== '--out' && args[index - 1] !== '--out'
  );
  if (!out || files.length === 0) {
    console.error(usage());
    process.exit(1);
  }
  const pdfs = files.map((file) => readFileSync(file));
  const { exported } = await writeExport(out, pdfs);
  console.log(
    JSON.stringify(
      {
        out,
        transactions: exported.timeline.length,
        gaps: exported.gaps.length,
        manifestRoot: exported.manifestRoot,
      },
      null,
      2
    )
  );
} else if (command === 'verify') {
  const dir = flagValue(args, '--export');
  if (!dir) {
    console.error(usage());
    process.exit(1);
  }
  const exported = JSON.parse(
    readFileSync(path.join(dir, 'timeline-export.json'), 'utf8')
  );
  verifyCaseTimelineExport(exported);
  console.log(
    JSON.stringify(
      {
        ok: true,
        transactions: exported.timeline.length,
        manifestRoot: exported.manifestRoot,
        caveat: exported.caveat,
      },
      null,
      2
    )
  );
} else {
  console.error(usage());
  process.exit(1);
}
