import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

test('kar-semantics renderReport rejects exotic summaries, prevents empty-ci95 NaN bug, and escapes Markdown cells', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    const rejected = Promise.reject(new Error('boom'));
    rejected.catch(() => {});
    const strippedRej = Object.setPrototypeOf(rejected, null);
    const strippedErr = Object.setPrototypeOf(new Error('x'), null);
    const tagSpoofedErr = Object.defineProperty(
      Object.setPrototypeOf(new Error('y'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );

    for (const bad of [
      null,
      undefined,
      [],
      new Date(),
      new Map(),
      new Set(),
      strippedErr,
      tagSpoofedErr,
      strippedWr,
      strippedFr,
      strippedRej,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      rev.proxy,
    ]) {
      assert.throws(() => renderReport(bad), TypeError);
    }

    const revArr = Proxy.revocable([], {});
    revArr.revoke();
    const hugeSparse = new Array(10_000_000);
    const negZeroLen = new Proxy([0.1, 0.2], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const throwingObj = {};
    Object.defineProperty(throwingObj, 'mean', {
      enumerable: true,
      get() {
        throw new Error('boom-mean');
      },
    });
    let decisionReads = 0;
    const toctouSummary = {
      get decision() {
        decisionReads += 1;
        return decisionReads === 1
          ? {
              label: 'NO_GO',
              oppGain: Number.NaN,
              disconnectGain: Number.POSITIVE_INFINITY,
              devDGain: -0,
            }
          : null;
      },
      holdout: {
        s1: {
          support: { mean: 0.8, n: 10, ci95: [] },
          opposition: { mean: 0.5, n: 5, ci95: [0.2, 0.8] },
          qualifier: { mean: -0, n: 5, ci95: [0.1, 0.2] },
          temporal: { mean: 0.4, n: 5, ci95: hugeSparse },
          disconnect: { mean: 0.3, n: 5, ci95: revArr.proxy },
        },
        s0: {
          support: { mean: 0.6, n: 5, ci95: negZeroLen },
          opposition: throwingObj,
        },
      },
      ablations: {
        'bad|row\ninject': {
          developmentOpposition: { mean: 0.5, n: 2, ci95: [] },
        },
      },
      audits: {
        s1: {
          bytes: { mean: 100, n: 2, median: -0 },
          relations: { symKey: Symbol('s'), nullProto: Object.create(null) },
        },
      },
    };

    const md = renderReport(toctouSummary);
    assert.equal(decisionReads, 1);
    assert.equal(md.includes('NaN'), false);
    assert.equal(md.includes('Infinity'), false);
    assert.equal(md.includes('-0.0'), false);
    assert.match(md, /80\.0% n=10/);
    assert.match(md, /50\.0% \[20\.0, 80\.0\] n=5/);
    assert.match(md, /bad\\\|row inject/);

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('kar-semantics renderReport renders committed results/summary.json cleanly', () => {
  const realSummary = JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, '../results/summary.json'),
      'utf8'
    )
  );
  const md = renderReport(realSummary);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('Infinity'), false);
  assert.match(md, /## Decision/);
  assert.match(md, /## Gain/);
});

test('kar-semantics renderReport single-reads development/holdout and prevents 1e308 Infinity and -0.0 formatting', () => {
  let devReads = 0;
  let holdoutReads = 0;
  const summary = {
    decision: {
      label: 'NO_GO',
      oppGain: 1e308,
      disconnectGain: -0.0001,
      devDGain: -0,
    },
    get development() {
      devReads += 1;
      return {
        s1: {
          support: { mean: 1e308, n: 5, ci95: [1e308, 1e308] },
          opposition: { mean: -0.0001, n: 5, ci95: [-0.0001, 0.5] },
          qualifier: { mean: 0.5, n: 5, ci95: [1e308, 1e308] },
        },
      };
    },
    get holdout() {
      holdoutReads += 1;
      return {
        s1: {
          support: { mean: -0.0001, n: 4, ci95: [-0.0001, 0.25] },
        },
      };
    },
    audits: {
      s1: {
        claims: { mean: -0.0001, n: 2 },
      },
    },
  };

  const md = renderReport(summary);
  assert.equal(devReads, 1);
  assert.equal(holdoutReads, 1);
  assert.equal(md.includes('Infinity'), false);
  assert.equal(md.includes('NaN'), false);
  assert.equal(md.includes('-0.0'), false);
  assert.match(md, /0\.0% \[0\.0, 50\.0\] n=5/);
  assert.match(md, /Holdout disconnect gain: 0\.0 points/);
});
