import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import { validateKarPlan } from '../dist/kar/index.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const example = `${repo}/examples/kar`;
const planText = readFileSync(`${example}/plan.json`, 'utf8');
const count = 'a whole number from 0 to 9007199254740991';

function problems(change) {
  const plan = JSON.parse(planText);
  const checked = validateKarPlan(change(plan) ?? plan);
  if (checked.ok) return [];
  for (const { code } of checked.errors) assert.equal(code, 'KAR_PLAN_INVALID');
  return checked.errors.map(({ path, message }) => [path, message]);
}

test('validateKarPlan names the field that is wrong', () => {
  assert.deepEqual(
    problems(() => {}),
    []
  );
  for (const [path, message, change] of [
    ['', 'A KAR plan must be a plain object.', () => 'plan.json'],
    ['version', 'version must be 1.', (p) => void (p.version = '1')],
    [
      'bounds.maxCoverVisits',
      `bounds.maxCoverVisits is missing. It must be ${count}.`,
      (p) => void delete p.bounds.maxCoverVisits,
    ],
    [
      'coverageMode',
      'coverageMode is missing. It must be "requirements" or "nonempty".',
      (p) => void delete p.coverageMode,
    ],
    [
      'maxDepth',
      'maxDepth is not a field of a KAR plan.',
      (p) => void (p.maxDepth = 2),
    ],
    [
      'floors.F_S',
      'floors.F_S must be a decimal string such as "1" or "0.5", with at most 6 decimals.',
      (p) => void (p.floors.F_S = 1),
    ],
    [
      'requirements.F_A',
      'requirements.F_A is missing. It must be a list of non-empty strings without duplicates.',
      (p) => void delete p.requirements.F_A,
    ],
    [
      'requirements.F_S',
      'requirements.F_S has 5 entries, and bounds.maxRequirementsPerFrontier is 4.',
      (p) => void (p.requirements.F_S = ['a', 'b', 'c', 'd', 'e']),
    ],
    [
      'frontierMap.supports',
      'frontierMap.supports must be one of F_S, F_O, F_Q, F_T, F_A.',
      (p) => void (p.frontierMap.supports = 'S'),
    ],
    [
      'frontierMap["cited by\\u0000"]',
      'frontierMap["cited by\\u0000"] must be one of F_S, F_O, F_Q, F_T, F_A.',
      (p) => void (p.frontierMap['cited by\0'] = 'S'),
    ],
    [
      'frontierMap["a\\u007f\\u009b31m\\u202eb"]',
      'frontierMap["a\\u007f\\u009b31m\\u202eb"] must be one of F_S, F_O, F_Q, F_T, F_A.',
      (p) => void (p.frontierMap['a\x7f\x9b31m\u202eb'] = 'S'),
    ],
    [
      'anchor.witness[0].nodeId',
      'anchor.witness[0].nodeId is missing. It must be a non-empty string.',
      (p) => void delete p.anchor.witness[0].nodeId,
    ],
    [
      'anchor.procedure',
      'anchor.procedure is missing. It must be "member-id-v1".',
      (p) => void (p.anchor = { mode: 'recompute' }),
    ],
    [
      'asOf',
      'asOf must be a calendar date as YYYY-MM-DD.',
      (p) => void (p.asOf = '2026-02-30'),
    ],
    [
      'lexical',
      'lexical is missing. It must be null, or an object with frontier and evidenceIds.',
      (p) => void delete p.lexical,
    ],
  ]) {
    assert.deepEqual(problems(change), [[path, message]], path);
  }
});

test('every refused change of a valid plan has a named problem', () => {
  const values = [undefined, null, -1, 0.5, 1e300, '', 'x', true, [], [1], {}];
  let refused = 0;
  function visit(path) {
    const read = (plan) => path.reduce((value, key) => value[key], plan);
    const target = read(JSON.parse(planText));
    if (!target || typeof target !== 'object') return;
    for (const key of [...Object.keys(target), 'extra']) {
      for (const value of values) {
        const found = problems((plan) => {
          const parent = read(plan);
          if (value === undefined) delete parent[key];
          else parent[key] = value;
        });
        if (found.length === 0) continue;
        refused += 1;
        assert.notEqual(found[0][0], '', `${[...path, key]} = ${value}`);
      }
      if (key !== 'extra') visit([...path, key]);
    }
  }
  visit([]);
  assert.ok(refused > 400, String(refused));
});

test('the list of problems is bounded, and a plan that cannot be read is refused', () => {
  const symbols = Array.from({ length: 5000 }, (_, index) => [`r${index}`, 0]);
  const many = problems(
    (p) => void (p.frontierMap = Object.fromEntries(symbols))
  );
  assert.equal(many.length, 20);
  const holes = (p) =>
    void (p.lexical = { frontier: 'F_S', evidenceIds: new Array(2 ** 32 - 1) });
  assert.deepEqual(problems(holes), [
    [
      'lexical.evidenceIds',
      'lexical.evidenceIds must be a list of non-empty strings.',
    ],
  ]);
  const negative = problems(
    (p) => void (p.bounds.maxRequirementsPerFrontier = -1)
  );
  assert.deepEqual(
    negative.map(([path]) => path),
    ['bounds.maxRequirementsPerFrontier']
  );

  let reads = 0;
  const unreadable = problems((p) =>
    Object.defineProperty(p, 'version', {
      enumerable: true,
      get() {
        reads += 1;
        if (reads > 1) throw new Error('no second read');
        return 2;
      },
    })
  );
  assert.deepEqual(unreadable, [['', 'The plan is not a valid KAR plan.']]);
});

test('the lint warning and the plan template error give the reason', () => {
  const reason = `bounds.maxCoverVisits is missing. It must be ${count}.`;
  const plan = JSON.parse(planText);
  delete plan.bounds.maxCoverVisits;

  const { source } = authoring.parseCegSource(
    readFileSync(`${repo}/examples/kar-ceg/manual/knowledge.ceg.yaml`, 'utf8')
  );
  const warning = authoring
    .lintCegSource(source, { plan })
    .find((item) => item.code === 'CEG_PLAN_INVALID');
  assert.equal(
    warning.message,
    `The supplied plan is not a valid KAR plan. Readiness was not checked. ${reason}`
  );

  const loaded = loadDomainDirectory(authoring, `${repo}/domains/contracts`);
  const pack = structuredClone(loaded.pack);
  const [name] = Object.keys(pack.planTemplates);
  delete pack.planTemplates[name].bounds.maxCoverVisits;
  const interpreted = authoring.interpretDomainPack(pack);
  assert.equal(interpreted.ok, false);
  assert.deepEqual(
    interpreted.diagnostics.map((item) => [item.path, item.message]),
    [
      [
        `planTemplates.${name}`,
        `Plan template does not instantiate a frozen KAR plan. ${reason}`,
      ],
    ]
  );

  const term = structuredClone(loaded.pack);
  term.planTemplates[name].anchor.queryTerm = 5;
  assert.equal(
    authoring.interpretDomainPack(term).diagnostics[0].message,
    'Plan template does not instantiate a frozen KAR plan. anchor.queryTerm must be a string.'
  );
});
