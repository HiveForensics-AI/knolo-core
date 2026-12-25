/**
 * Differential conformance run for the TypeScript, Rust and Python runtimes.
 * See README.md for the options.
 *
 *   node conformance/differential/run.mjs --seed 1 --cases 500
 *   node conformance/differential/run.mjs --family query --seed 7 --only 118
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { imageCase, karCase, kiteCase, queryCase } from './generators.mjs';
import { createRandom } from './prng.mjs';
import { karBinding, runTypescript } from './typescript-runner.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const FAMILIES = {
  image: imageCase,
  query: queryCase,
  kar: (random) => karCase(random, { knowledgeRoot: karBinding }),
  kite: kiteCase,
};

export function makeCases({ seed, cases, families = Object.keys(FAMILIES) }) {
  return families.flatMap((family) => {
    const make = FAMILIES[family];
    if (!make) throw new Error(`Unknown family ${family}.`);
    const stream = Object.keys(FAMILIES).indexOf(family);
    return Array.from({ length: cases }, (_, index) => {
      // Every case has its own stream, so one case can be replayed alone.
      const random = createRandom(seed * 1_000_003 + stream * 500_009 + index);
      return { family, index, ...make(random) };
    });
  });
}

function runProcess(command, args, cases, env = {}) {
  const input = cases.map((item, id) => {
    const fields = item.fields.map((bytes) => bytes.toString('hex'));
    return `${[id, item.operation, ...fields].join('\t')}\n`;
  });
  const child = spawnSync(command, args, {
    input: input.join(''),
    maxBuffer: 2 ** 30,
    cwd: root,
    env: { ...process.env, ...env },
  });
  if (child.error) throw child.error;
  const results = child.stdout
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [, outcome, payload] = line.split('\t');
      return { outcome, text: Buffer.from(payload, 'hex').toString('utf8') };
    });
  if (results.length === 0 && cases.length > 0)
    throw new Error(`${command} produced no results: ${child.stderr}`);
  // A runner that dies (stack overflow, abort) loses the case it was on and
  // everything after it.
  if (results.length < cases.length)
    results.push({
      outcome: 'crash',
      text: `runner exited with ${child.signal ?? child.status}`,
    });
  while (results.length < cases.length)
    results.push({ outcome: 'skipped', text: '' });
  return results;
}

const RUNNERS = {
  typescript: (cases) => cases.map(runTypescript),
  rust: (cases) =>
    runProcess(
      'cargo',
      [
        'run',
        '--quiet',
        '--release',
        '--manifest-path',
        'packages/core-rust/Cargo.toml',
        '--example',
        'differential_runner',
      ],
      cases
    ),
  python: (cases) =>
    runProcess(
      process.env.PYTHON ?? 'python3',
      ['conformance/differential/python_runner.py'],
      cases,
      {
        PYTHONPATH: path.join(root, 'packages/core-python/src'),
        PYTHONDONTWRITEBYTECODE: '1',
      }
    ),
};

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== 'object') return value;
  const keys = Object.keys(value).sort();
  return keys.map((key) => [key, sortKeys(value[key])]);
}

/** JSON.parse rounds large integers, so tag them as text first. */
function parseExactly(text) {
  const tagged = text.replace(/"(?:[^"\\]|\\.)*"|-?\d{16,}/gu, (token) =>
    token.startsWith('"') ? token : `{"integer":"${token}"}`
  );
  return sortKeys(JSON.parse(tagged));
}

/** What has to be equal: the output, or the fact that the input is rejected. */
function view({ operation }, { outcome, text }) {
  // KAR error codes are part of the contract. Other messages are not.
  if (outcome === 'error') return operation === 'kar' ? text : 'error';
  if (outcome !== 'ok') return outcome;
  const json = operation === 'kar' || operation === 'kite';
  return `ok ${json ? JSON.stringify(parseExactly(text)) : text}`;
}

export function compare(cases, runners = RUNNERS) {
  const names = Object.keys(runners);
  const results = names.map((name) => runners[name](cases));
  return cases.flatMap((item, index) => {
    const used = names.filter((name) => item.runtimes.includes(name));
    const own = used.map((name) => results[names.indexOf(name)][index]);
    const views = own.map((result) => view(item, result));
    const crashed = own.some((result) => result.outcome === 'crash');
    if (new Set(views).size <= 1 && !crashed) return [];
    return [
      {
        ...item,
        results: Object.fromEntries(used.map((name, at) => [name, own[at]])),
      },
    ];
  });
}

/** One line per cause: outcomes and messages without case-specific values. */
export function signature({ family, results }) {
  const outputs = [];
  const parts = Object.entries(results).map(([name, { outcome, text }]) => {
    if (outcome === 'ok') {
      if (!outputs.includes(text)) outputs.push(text);
      return `${name}: output ${'ABC'[outputs.indexOf(text)]}`;
    }
    const message = text
      .replace(/"[^"]*"|'[^']*'/gu, '_')
      .replace(/(token|field|literal|encoding): .*$/su, '$1: _')
      .replace(/sha256-\w+/gu, '_')
      .replace(/\d+/gu, '#')
      .replace(/\s+/gu, ' ')
      .slice(0, 100);
    return `${name}: ${outcome} ${message}`;
  });
  return [family, ...parts].join(' | ');
}

/** The cases that diverge now, by family. Cases are fixed by seed and count. */
export function makeBaseline(divergences, { seed, cases }) {
  const families = {};
  for (const { family, index } of divergences)
    (families[family] ??= []).push(index);
  return { seed, cases, families };
}

export function newDivergences(divergences, { families }) {
  return divergences.filter(
    ({ family, index }) => !families[family]?.includes(index)
  );
}

function firstDifference(results) {
  const texts = Object.entries(results).map(([name, { outcome, text }]) => [
    name,
    outcome === 'ok' ? text : `${outcome}: ${text}`,
  ]);
  const [[, first]] = texts;
  let at = 0;
  while (at < first.length && texts.every(([, text]) => text[at] === first[at]))
    at += 1;
  const from = Math.max(0, at - 40);
  return texts.map(
    ([name, text]) =>
      `    ${name.padEnd(10)} ${JSON.stringify(text.slice(from, at + 80))}`
  );
}

function report({ family, index, note, results, fields }, seed, dump) {
  console.log(
    `\n${family} seed ${seed} case ${index}: ${JSON.stringify(note)}`
  );
  for (const line of firstDifference(results)) console.log(line);
  if (!dump) return;
  fields.forEach((bytes, at) => {
    const binary = at === 0 && family !== 'kite';
    const text = binary ? bytes.toString('hex') : bytes.toString('utf8');
    console.log(`    field ${at} ${text}`);
  });
}

function main() {
  const { values } = parseArgs({
    options: {
      seed: { type: 'string', default: '1' },
      cases: { type: 'string', default: '500' },
      family: { type: 'string' },
      only: { type: 'string' },
      runtimes: { type: 'string' },
      show: { type: 'string', default: '5' },
      dump: { type: 'boolean', default: false },
      baseline: { type: 'string' },
      'write-baseline': { type: 'string' },
    },
  });
  const seed = Number(values.seed);
  const only = values.only === undefined ? undefined : Number(values.only);
  const names = values.runtimes?.split(',') ?? Object.keys(RUNNERS);
  const cases = makeCases({
    seed,
    cases: only === undefined ? Number(values.cases) : only + 1,
    families: values.family?.split(','),
  }).filter((item) => only === undefined || item.index === only);
  const divergences = compare(
    cases,
    Object.fromEntries(names.map((name) => [name, RUNNERS[name]]))
  );
  const count = Number(values.cases);
  if (values['write-baseline']) {
    const text = JSON.stringify(
      makeBaseline(divergences, { seed, cases: count })
    );
    writeFileSync(values['write-baseline'], `${text}\n`);
  }
  const baseline = values.baseline
    ? JSON.parse(readFileSync(values.baseline, 'utf8'))
    : { seed, cases: count, families: {} };
  if (baseline.seed !== seed || baseline.cases !== count)
    throw new Error(
      `The baseline is for --seed ${baseline.seed} --cases ${baseline.cases}.`
    );
  const fresh = newDivergences(divergences, baseline);

  const groups = new Map();
  for (const item of fresh) {
    const key = signature(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  // One example of each cause before a second example of any.
  for (const [item] of [...groups.values()].slice(0, Number(values.show)))
    report(item, seed, values.dump);
  if (groups.size) console.log('');
  const rows = [...groups].sort(([, a], [, b]) => b.length - a.length);
  for (const [text, items] of rows)
    console.log(`${String(items.length).padStart(5)}  ${text}`);

  const known = divergences.length - fresh.length;
  const total = Object.entries(baseline.families)
    .filter(([family]) => cases.some((item) => item.family === family))
    .reduce((sum, [, indexes]) => sum + indexes.length, 0);
  if (known < total)
    console.log(`${total - known} baseline cases agree now. Write it again.`);
  console.log(
    `${cases.length} cases, ${divergences.length} divergences, ` +
      `${fresh.length} new`
  );
  process.exitCode = fresh.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
