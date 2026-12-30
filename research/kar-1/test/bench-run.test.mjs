import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { evaluate } from '../dist/index.js';
import {
  DEFAULT_REPORT_PATH,
  escapeMarkdownCell,
  formatBenchmarkReport,
  resultsMatchReplay,
  runBenchmark,
  writeReportAtomic,
} from '../bench/run.mjs';

function buildStrippedExotics(validFields) {
  const factories = [
    () => new Error('err'),
    () => new Date(),
    () => /re/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => {
      const p = Promise.reject(new Error('rejected'));
      p.catch(() => {});
      return p;
    },
    () => new ArrayBuffer(4),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new DOMException('x'),
    () => new EventTarget(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Headers(),
    () => new FormData(),
    () => new Response('x'),
    () => new Request('https://example.com'),
    () => new Intl.DateTimeFormat('en'),
    () => new Intl.NumberFormat('en'),
    () => new Intl.Collator('en'),
    () => new Intl.PluralRules('en'),
    () => new Intl.RelativeTimeFormat('en'),
    () => new Intl.ListFormat('en'),
    () => new Intl.Segmenter('en'),
    () => new Intl.DisplayNames('en', { type: 'region' }),
    () => new Intl.Locale('en'),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => new Map().values(),
    () => new Set().values(),
  ];
  const out = [];
  for (const make of factories) {
    out.push(Object.assign(Object.setPrototypeOf(make(), null), validFields));
    out.push(
      Object.assign(
        Object.setPrototypeOf(make(), Object.prototype),
        validFields
      )
    );
  }
  return out;
}

test('runBenchmark replays deterministically and matches committed REPORT.md byte-for-byte', () => {
  const committed = readFileSync(DEFAULT_REPORT_PATH, 'utf8').replace(
    /\r\n/g,
    '\n'
  );
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-kar1-bench-'));
  try {
    const outPath = path.join(tmpDir, 'nested', 'REPORT.md');
    const result = runBenchmark({
      repeats: 100,
      outPath,
      writeFile: true,
      writeStdout: false,
      name: 'plain',
      message: 'plain',
      code: 1,
      type: 'plain',
      status: 200,
      method: 'GET',
      locked: false,
      baseName: 'en',
    });
    assert.equal(result.rows.length, 10);
    assert.equal(result.mismatches, 0);
    assert.equal(result.report, committed);
    assert.equal(readFileSync(outPath, 'utf8'), committed);
    assert.deepEqual(readdirSync(path.dirname(outPath)), ['REPORT.md']);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runBenchmark fails closed on grounding replay mismatches before writing output', () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-kar1-bench-fail-'));
  try {
    const outPath = path.join(tmpDir, 'REPORT.md');
    let calls = 0;
    const flakyKarRoot = (image, graph, query, plan) => {
      calls += 1;
      const res = evaluate(image, graph, query, plan);
      if (calls === 23) {
        return {
          ...res,
          roots: { ...res.roots, karRoot: 'sha256-' + '0'.repeat(64) },
        };
      }
      return res;
    };
    assert.throws(
      () =>
        runBenchmark({
          repeats: 5,
          outPath,
          writeFile: true,
          writeStdout: false,
          evaluateFn: flakyKarRoot,
        }),
      /replay produced 1 mismatches across 5 repeats/
    );
    assert.equal(existsSync(outPath), false);

    let frontierCalls = 0;
    const flakyFrontiers = (image, graph, query, plan) => {
      frontierCalls += 1;
      const res = evaluate(image, graph, query, plan);
      if (frontierCalls === 22) {
        return {
          ...res,
          frontiers: { ...res.frontiers, F_S: ['tampered'] },
        };
      }
      return res;
    };
    assert.throws(
      () =>
        runBenchmark({
          repeats: 5,
          outPath,
          writeFile: true,
          writeStdout: false,
          evaluateFn: flakyFrontiers,
        }),
      /replay produced 1 mismatches across 5 repeats/
    );
    assert.equal(existsSync(outPath), false);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resultsMatchReplay rejects empty/malformed/divergent objects, NaN vs null, and revoked Proxies without throwing', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.equal(resultsMatchReplay({}, {}), false);
  assert.equal(resultsMatchReplay([], []), false);
  assert.equal(
    resultsMatchReplay({ status: 'SATISFIED' }, { status: 'SATISFIED' }),
    false
  );
  assert.equal(
    resultsMatchReplay(
      {
        status: 'SATISFIED',
        roots: { a: Number.NaN },
        evidenceIds: [],
        frontiers: {},
      },
      {
        status: 'SATISFIED',
        roots: { a: null },
        evidenceIds: [],
        frontiers: {},
      }
    ),
    false
  );
  assert.equal(
    resultsMatchReplay(
      {
        status: 'SATISFIED',
        roots: { karRoot: 'sha256-a', extra: Number.NaN },
        evidenceIds: [],
        frontiers: {},
      },
      {
        status: 'SATISFIED',
        roots: { karRoot: 'sha256-a', extra: null },
        evidenceIds: [],
        frontiers: {},
      }
    ),
    false
  );
  assert.equal(resultsMatchReplay(revoked, {}), false);
  assert.equal(resultsMatchReplay({}, revoked), false);

  const base = {
    status: 'SATISFIED',
    roots: { karRoot: 'sha256-a', anchorRoot: 'sha256-b' },
    evidenceIds: ['opp', 'support'],
    frontiers: { F_S: ['support'], F_O: ['opp'], F_Q: [], F_T: [], F_A: [] },
  };
  assert.equal(
    resultsMatchReplay(base, JSON.parse(JSON.stringify(base))),
    true
  );
  assert.equal(
    resultsMatchReplay(base, {
      ...base,
      status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
    }),
    false
  );
  assert.equal(
    resultsMatchReplay(base, { ...base, evidenceIds: ['opp'] }),
    false
  );
  assert.equal(
    resultsMatchReplay(base, {
      ...base,
      roots: { ...base.roots, anchorRoot: 'sha256-c' },
    }),
    false
  );
  assert.equal(
    resultsMatchReplay(base, {
      ...base,
      frontiers: { ...base.frontiers, F_Q: ['extra'] },
    }),
    false
  );
});

test('escapeMarkdownCell and formatBenchmarkReport neutralize bare CR, backslash-pipe, row.size injection, and invalid roots', () => {
  assert.equal(escapeMarkdownCell('a | b\nc\r\nd'), 'a \\| b c d');
  assert.equal(escapeMarkdownCell('a\rb'), 'a b');
  assert.equal(escapeMarkdownCell('foo\\|bar'), 'foo\\\\\\|bar');
  assert.throws(() => escapeMarkdownCell(Object.create(null)), TypeError);

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => escapeMarkdownCell(revoked), TypeError);
  assert.throws(() => formatBenchmarkReport(), TypeError);
  assert.throws(() => formatBenchmarkReport(revoked), TypeError);

  assert.throws(
    () =>
      formatBenchmarkReport({
        rows: [
          {
            name: 'case',
            status: 'SATISFIED',
            size: '1 | INJECTED\n| bad |',
            evidence: 'e',
            frontiers: 'f',
          },
        ],
        groundedKarRoot: 'sha256-x',
        repeats: 10,
        mismatches: 0,
      }),
    RangeError
  );
  assert.throws(
    () =>
      formatBenchmarkReport({
        rows: [],
        groundedKarRoot: undefined,
        repeats: 10,
        mismatches: 0,
      }),
    TypeError
  );
  assert.throws(
    () =>
      formatBenchmarkReport({
        rows: [],
        groundedKarRoot: 'sha256-bad`tick',
        repeats: 10,
        mismatches: 0,
      }),
    TypeError
  );
  assert.throws(
    () =>
      formatBenchmarkReport({
        rows: [],
        groundedKarRoot: 'sha256-x',
        repeats: 10,
        mismatches: 1,
      }),
    /Refusing to emit report with 1 replay mismatches/
  );
  assert.throws(
    () =>
      formatBenchmarkReport({
        rows: [],
        groundedKarRoot: 'sha256-x',
        repeats: 10,
        mismatches: Object.create(null),
      }),
    RangeError
  );
});

test('writeReportAtomic and runBenchmark reject symlinked ancestor dirs, trailing separators, non-boolean flags, and all 84 stripped exotic options', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const validFields = { repeats: 1, writeFile: false, writeStdout: false };
  const strippedExotics = buildStrippedExotics(validFields);
  assert.equal(strippedExotics.length, 84);
  for (const badOpts of [
    null,
    [],
    revoked,
    DOMException.prototype,
    EventTarget.prototype,
    Headers.prototype,
    Intl.DateTimeFormat.prototype,
    Object.create(validFields),
    ...strippedExotics,
  ]) {
    assert.throws(() => runBenchmark(badOpts), TypeError);
  }

  assert.throws(
    () => runBenchmark({ repeats: -1, writeFile: false, writeStdout: false }),
    RangeError
  );
  assert.throws(
    () => runBenchmark({ repeats: -0, writeFile: false, writeStdout: false }),
    RangeError
  );

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-kar1-atomic-'));
  try {
    const outPath = path.join(tmpDir, 'never-written.md');
    assert.throws(
      () =>
        runBenchmark({
          repeats: 1,
          outPath,
          writeFile: 'false',
          writeStdout: false,
        }),
      TypeError
    );
    assert.equal(existsSync(outPath), false);

    assert.throws(
      () =>
        runBenchmark({
          repeats: 1,
          outPath,
          writeFile: false,
          writeStdout: 'false',
        }),
      TypeError
    );

    assert.throws(() => writeReportAtomic('', 'ok'), TypeError);
    assert.throws(
      () => writeReportAtomic(path.join(tmpDir, 'bad\0.md'), 'ok'),
      TypeError
    );
    const trailingSlashPath = path.join(tmpDir, 'should-be-dir') + path.sep;
    assert.throws(() => writeReportAtomic(trailingSlashPath, 'ok'), TypeError);
    assert.equal(existsSync(path.join(tmpDir, 'should-be-dir')), false);
    assert.throws(
      () => writeReportAtomic(tmpDir, 'ok'),
      /Refusing to overwrite directory/
    );

    const target = path.join(tmpDir, 'target.md');
    writeFileSync(target, 'keep\n', 'utf8');
    const link = path.join(tmpDir, 'link.md');
    let symlinkCreated = false;
    try {
      symlinkSync(target, link);
      symlinkCreated = true;
    } catch (err) {
      if (!err || (err.code !== 'EPERM' && err.code !== 'EACCES')) throw err;
    }
    if (symlinkCreated) {
      assert.throws(
        () => writeReportAtomic(link, 'overwritten\n'),
        /Refusing to overwrite symbolic link/
      );
      assert.equal(readFileSync(target, 'utf8'), 'keep\n');
    }

    const realSubDir = path.join(tmpDir, 'real-dir');
    mkdirSync(realSubDir);
    const symDir = path.join(tmpDir, 'sym-dir');
    symlinkSync(
      realSubDir,
      symDir,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    assert.throws(
      () => writeReportAtomic(symDir, 'overwritten\n'),
      /Refusing to overwrite symbolic link/
    );
    assert.throws(
      () => writeReportAtomic(path.join(symDir, 'escaped.md'), 'pwned\n'),
      /Refusing to traverse symbolic link ancestor/
    );
    assert.equal(existsSync(path.join(realSubDir, 'escaped.md')), false);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
