import assert from 'node:assert/strict';
import test from 'node:test';
import {
  selectAgentIdFromRouteDecisionV1,
  validateRouteDecisionV1,
} from '../dist/index.js';

// localeCompare() without arguments uses the host's default ICU locale. These
// tests reproduce a host locale in-process by routing argument-less
// localeCompare() calls through an explicit Intl.Collator, so they do not
// depend on LANG or LC_ALL (which ICU ignores on Windows). The helper patches
// String.prototype, so the tests in this file must stay sequential (the
// node:test default).
async function withHostCollation(locale, fn) {
  const original = String.prototype.localeCompare;
  const collator = new Intl.Collator(locale);
  String.prototype.localeCompare = function (that, locales, options) {
    if (locales !== undefined || options !== undefined) {
      return original.call(this, that, locales, options);
    }
    return collator.compare(String(this), String(that));
  };
  try {
    return await fn();
  } finally {
    String.prototype.localeCompare = original;
  }
}

const HOST_LOCALES = ['en-US', 'sv-SE'];
const EN_US = new Intl.Collator('en-US');
const SV_SE = new Intl.Collator('sv-SE');
// en-US sorts '\u00e4' before 'z' and '\u00fe' after it; sv-SE does the
// opposite for both ('\u00fe' as "th"). A Node build without that data cannot
// tell the two collations apart, so the cross-locale tests skip there.
const NEEDS_TWO_COLLATIONS =
  EN_US.compare('\u00e4', 'z') < 0 &&
  SV_SE.compare('\u00e4', 'z') > 0 &&
  EN_US.compare('\u00fe', 'z') > 0 &&
  SV_SE.compare('\u00fe', 'z') < 0
    ? {}
    : { skip: 'this Node build cannot tell en-US and sv-SE collation apart' };

const agent = (id) => ({
  id,
  version: 1,
  systemPrompt: ['p'],
  retrievalDefaults: { namespace: ['support'] },
});

const decision = (selected, candidates) => ({
  type: 'route_decision',
  selected,
  candidates,
});

const registry = {
  'support.agent': agent('support.agent'),
  'billing.agent': agent('billing.agent'),
};

// With no usable selected or candidate id, routing falls back to the first
// registered key in code-unit order.
const DEFAULT_FALLBACK = { agentId: 'billing.agent', reason: 'fallback' };
// For valid registries only: an undefined `reg` means `registry`. Tests of
// invalid registries call selectAgentIdFromRouteDecisionV1 directly.
const select = (d, reg = registry, opts) =>
  selectAgentIdFromRouteDecisionV1(d, reg, opts);

test('non-string agent ids are not coerced into registry keys', () => {
  const arrayId = ['support.agent'];
  assert.deepEqual(
    validateRouteDecisionV1(
      decision(arrayId, [{ agentId: 'support.agent', score: 1 }]),
      registry
    ),
    {
      ok: false,
      error: 'selected agent id must be a non-empty string, got an array',
    }
  );
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('support.agent', [
        { agentId: 'support.agent', score: 1 },
        { agentId: arrayId, score: 1 },
      ]),
      registry
    ),
    {
      ok: false,
      error: 'candidate agent id must be a non-empty string, got an array',
    }
  );
  for (const selected of [arrayId, new String('support.agent'), 1, null]) {
    assert.deepEqual(
      select(decision(selected, [{ agentId: 'missing.agent', score: 1 }])),
      DEFAULT_FALLBACK
    );
  }
  assert.deepEqual(
    select(decision('missing.agent', [{ agentId: arrayId, score: 1 }])),
    DEFAULT_FALLBACK
  );
  assert.deepEqual(
    select(decision('missing.agent', []), registry, {
      fallbackAgentId: arrayId,
    }),
    DEFAULT_FALLBACK
  );
});

test('an empty-string registry key never resolves as an agent', () => {
  const withEmpty = { '': agent(''), 'z.agent': agent('z.agent') };
  const zFallback = { agentId: 'z.agent', reason: 'fallback' };
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('', [{ agentId: 'z.agent', score: 1 }]),
      withEmpty
    ),
    {
      ok: false,
      error:
        'selected agent id must be a non-empty string, got an empty string',
    }
  );
  assert.deepEqual(select(decision('missing.agent', []), withEmpty), zFallback);
  assert.deepEqual(select(decision('', []), withEmpty), zFallback);
  assert.deepEqual(
    select(decision('missing.agent', [{ agentId: '', score: 1 }]), withEmpty),
    zFallback
  );
  assert.deepEqual(
    select(decision('missing.agent', []), withEmpty, { fallbackAgentId: '' }),
    zFallback
  );
});

const REGISTRY_ERROR =
  'agent registry must be an object keyed by agent id, not a primitive, a function, an array, an ArrayBuffer view or a String object';

test('values that are not keyed objects are not agent registries', () => {
  const boxed = Object.assign(new String('abc'), { a: agent('a') });
  // Symbol.toStringTag does not hide a String object.
  const tagged = Object.assign(new String('abc'), { a: agent('a') });
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Object' });
  const typed = Object.assign(new Uint8Array([1, 2, 3]), { a: agent('a') });
  for (const bad of [
    'abc',
    new String('abc'),
    boxed,
    tagged,
    typed,
    Object.assign(new DataView(new ArrayBuffer(8)), { a: agent('a') }),
    Object.assign(function agents() {}, { a: agent('a') }),
    [agent('0')],
    null,
    undefined,
    42,
  ]) {
    const label = Object.prototype.toString.call(bad);
    for (const id of ['0', 'length', 'a']) {
      assert.deepEqual(
        validateRouteDecisionV1(decision(id, [{ agentId: id, score: 1 }]), bad),
        { ok: false, error: REGISTRY_ERROR },
        label + ' ' + id
      );
      assert.deepEqual(
        selectAgentIdFromRouteDecisionV1(
          decision(id, [{ agentId: id, score: 1 }]),
          bad,
          { fallbackAgentId: id }
        ),
        { agentId: '', reason: 'fallback' },
        label + ' ' + id
      );
    }
  }
});

test('registry detection does not read Symbol.toStringTag', () => {
  const taggedString = { a: agent('a'), [Symbol.toStringTag]: 'String' };
  const throwingTag = { a: agent('a') };
  Object.defineProperty(throwingTag, Symbol.toStringTag, {
    get() {
      throw new Error('Symbol.toStringTag was read');
    },
  });
  for (const reg of [taggedString, throwingTag]) {
    assert.deepEqual(validateRouteDecisionV1(decision('a', []), reg), {
      ok: true,
    });
    assert.deepEqual(select(decision('a', []), reg), {
      agentId: 'a',
      reason: 'selected',
    });
  }
});

test('a Proxy is not unwrapped, and wrapped containers still register nothing', () => {
  // A Proxy hides the internal slots that the String brand check reads, but
  // entries must still be non-array objects: the characters, numbers and
  // "length" of a wrapped String object or typed array never register an
  // agent, and Array.isArray() sees through a Proxy.
  for (const [name, wrapped] of [
    ['Proxy(String)', new Proxy(new String('abc'), {})],
    ['Proxy(Uint8Array)', new Proxy(new Uint8Array([1, 2, 3]), {})],
    ['Proxy(Array)', new Proxy([agent('0')], {})],
  ]) {
    for (const id of ['0', 'length']) {
      const label = name + ' ' + id;
      assert.equal(
        validateRouteDecisionV1(decision(id, []), wrapped).ok,
        false,
        label
      );
      assert.deepEqual(
        select(decision(id, [{ agentId: id, score: 1 }]), wrapped),
        { agentId: '', reason: 'fallback' },
        label
      );
    }
  }
});

test('registry entries must be objects and own properties', () => {
  const mixed = Object.assign(
    Object.create({ inherited: agent('inherited') }),
    {
      'a.agent': true,
      'b.agent': 'yes',
      'd.agent': [agent('d.agent')],
      'c.agent': agent('c.agent'),
    }
  );
  for (const id of [
    'a.agent',
    'b.agent',
    'd.agent',
    'inherited',
    'constructor',
    '__proto__',
  ]) {
    assert.deepEqual(
      validateRouteDecisionV1(decision(id, []), mixed),
      { ok: false, error: 'selected agent is not registered: ' + id },
      id
    );
    assert.deepEqual(
      select(decision(id, [{ agentId: id, score: 1 }]), mixed),
      { agentId: 'c.agent', reason: 'fallback' },
      id
    );
  }
});

test('malformed candidates are dropped before candidates are sorted', () => {
  const malformed = [
    [Symbol('agent'), 'symbol'],
    [Object.create(null), 'object'],
    [{ toString: null }, 'object'],
    [['a.agent'], 'an array'],
    [null, 'null'],
    [7, 'number'],
    ['', 'an empty string'],
    [undefined, 'undefined'],
  ];
  const ab = { 'a.agent': agent('a.agent'), 'b.agent': agent('b.agent') };
  for (const [bad, got] of malformed) {
    const label = Object.prototype.toString.call(bad);
    const candidates = [
      { agentId: 'b.agent', score: 0.5 },
      { agentId: bad, score: 0.5 },
      { agentId: 'a.agent', score: 0.5 },
    ];
    for (const list of [candidates, [...candidates].reverse()]) {
      assert.deepEqual(
        select(decision('missing.agent', list), ab),
        { agentId: 'a.agent', reason: 'top_candidate' },
        label
      );
    }
    assert.deepEqual(
      validateRouteDecisionV1(decision('a.agent', candidates), ab),
      {
        ok: false,
        error: 'candidate agent id must be a non-empty string, got ' + got,
      },
      label
    );
  }
  for (const candidates of [[null, 7, 'a.agent'], undefined, 'a.agent']) {
    assert.deepEqual(
      select(decision('missing.agent', candidates), ab),
      { agentId: 'a.agent', reason: 'fallback' },
      String(candidates)
    );
  }
  assert.deepEqual(
    validateRouteDecisionV1(decision('a.agent', undefined), ab),
    { ok: false, error: 'candidates must be an array' }
  );
  for (const [candidate, got] of [
    [null, 'null'],
    [7, 'number'],
    ['a.agent', 'string'],
    [[], 'an array'],
  ]) {
    assert.deepEqual(
      validateRouteDecisionV1(decision('a.agent', [candidate]), ab),
      { ok: false, error: 'candidate must be an object, got ' + got },
      got
    );
  }
  // A decision that is not an object (an array included, even one with
  // selected and candidates properties) is rejected by validate and has no
  // fields for select, which falls back; a null opts is no options.
  for (const d of [
    null,
    undefined,
    'a.agent',
    [],
    Object.assign([], { selected: 'b.agent', candidates: [] }),
  ]) {
    assert.deepEqual(validateRouteDecisionV1(d, ab), {
      ok: false,
      error: 'route decision must be an object',
    });
    assert.deepEqual(select(d, ab), { agentId: 'a.agent', reason: 'fallback' });
  }
  assert.deepEqual(select(decision('missing.agent', []), ab, null), {
    agentId: 'a.agent',
    reason: 'fallback',
  });
  // An array is not a candidate, even with agentId and score properties.
  assert.deepEqual(
    select(
      decision('missing.agent', [
        Object.assign([], { agentId: 'b.agent', score: 1 }),
        { agentId: 'a.agent', score: 0.1 },
      ]),
      ab
    ),
    { agentId: 'a.agent', reason: 'top_candidate' }
  );
});

test('candidates rank by score, and a score that is not a finite number ranks last', () => {
  const reg = {
    'a.agent': agent('a.agent'),
    'c.agent': agent('c.agent'),
    'm.agent': agent('m.agent'),
    'z.agent': agent('z.agent'),
  };
  const top = (candidates) =>
    select(decision('missing.agent', candidates), reg);
  assert.deepEqual(
    top([
      { agentId: 'a.agent', score: 0.5 },
      { agentId: 'z.agent', score: 0.9 },
    ]),
    { agentId: 'z.agent', reason: 'top_candidate' }
  );
  assert.deepEqual(
    top([
      { agentId: 'm.agent', score: 0.1 },
      { agentId: 'a.agent', score: 'n/a' },
    ]),
    { agentId: 'm.agent', reason: 'top_candidate' }
  );
  assert.deepEqual(
    top([
      { agentId: 'a.agent', score: Number.NaN },
      { agentId: 'm.agent' },
      { agentId: 'z.agent', score: 0 },
    ]),
    { agentId: 'z.agent', reason: 'top_candidate' }
  );
  assert.deepEqual(
    top([
      { agentId: 'unknown.agent', score: 1 },
      { agentId: 'a.agent', score: 0.1 },
      { agentId: 'z.agent', score: 0.9 },
    ]),
    { agentId: 'z.agent', reason: 'top_candidate' }
  );
  assert.deepEqual(
    top([
      { agentId: 'a.agent', score: Infinity },
      { agentId: 'm.agent', score: -10 },
      { agentId: 'z.agent', score: -Infinity },
    ]),
    { agentId: 'm.agent', reason: 'top_candidate' }
  );
  // A numeric string is ranked by its value, as b.score - a.score did on main.
  for (const [score, agentId] of [
    ['0.9', 'z.agent'],
    [' 0.05 ', 'a.agent'],
  ]) {
    assert.deepEqual(
      top([
        { agentId: 'z.agent', score },
        { agentId: 'a.agent', score: 0.1 },
      ]),
      { agentId, reason: 'top_candidate' },
      score
    );
  }
  // Surrounding white space is ignored, as Number() ignores it: ' 0.05 ' is
  // ranked as 0.05, above 0.01.
  assert.deepEqual(
    top([
      { agentId: 'z.agent', score: ' 0.05 ' },
      { agentId: 'a.agent', score: 0.01 },
    ]),
    { agentId: 'z.agent', reason: 'top_candidate' }
  );
  // main coerced these through b.score - a.score ('n/a' and '1abc' as NaN, a
  // tie; null as 0; true as 1) or threw (a symbol or a bigint); they now rank
  // after every finite score.
  for (const score of ['n/a', '1abc', null, true, Symbol('score'), 1n]) {
    assert.deepEqual(
      top([
        { agentId: 'a.agent', score },
        { agentId: 'z.agent', score: 0.1 },
      ]),
      { agentId: 'z.agent', reason: 'top_candidate' },
      String(score)
    );
  }
  // main read a blank string as 0; it now ranks after a negative finite score.
  for (const score of ['', '  ']) {
    assert.deepEqual(
      top([
        { agentId: 'a.agent', score },
        { agentId: 'z.agent', score: -1 },
      ]),
      { agentId: 'z.agent', reason: 'top_candidate' },
      JSON.stringify(score)
    );
  }
  // With no finite score at all, the id order decides, whatever the input order.
  const invalidScores = [
    { agentId: 'z.agent', score: Infinity },
    { agentId: 'a.agent', score: Number.NaN },
    { agentId: 'm.agent' },
  ];
  for (const list of [invalidScores, [...invalidScores].reverse()]) {
    assert.deepEqual(top(list), {
      agentId: 'a.agent',
      reason: 'top_candidate',
    });
  }
  assert.deepEqual(top([{ agentId: 'm.agent', score: 'n/a' }]), {
    agentId: 'm.agent',
    reason: 'top_candidate',
  });
});

test(
  'tied candidates are ordered by UTF-16 code units under every host collation',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const reg = {
      'zane.agent': agent('zane.agent'),
      '\u00e4dia.agent': agent('\u00e4dia.agent'),
    };
    for (const locale of HOST_LOCALES) {
      const pick = await withHostCollation(
        locale,
        () =>
          select(
            decision('missing.agent', [
              { agentId: '\u00e4dia.agent', score: 0.5 },
              { agentId: 'zane.agent', score: 0.5 },
            ]),
            reg
          ).agentId
      );
      // 'z' (U+007A) < '\u00e4' (U+00E4).
      assert.equal(pick, 'zane.agent', locale);
    }
  }
);

test('tied candidates are ordered by UTF-16 code units, case and composition included', async () => {
  // 'B' (U+0042) < 'a' (U+0061), and the decomposed 'e\u0301' (U+0065 U+0301)
  // < the composed '\u00e9' (U+00E9), which en-US collation treats as equal.
  for (const [first, second] of [
    ['B.agent', 'a.agent'],
    ['e\u0301.agent', '\u00e9.agent'],
  ]) {
    const reg = { [first]: agent(first), [second]: agent(second) };
    const candidates = [
      { agentId: second, score: 0.5 },
      { agentId: first, score: 0.5 },
    ];
    for (const list of [candidates, [...candidates].reverse()]) {
      const pick = await withHostCollation(
        'en-US',
        () => select(decision('missing.agent', list), reg).agentId
      );
      assert.equal(pick, first, first);
    }
  }
});

test('route decision fields are read at most once, and only when needed', () => {
  const ab = { 'a.agent': agent('a.agent'), 'b.agent': agent('b.agent') };
  // Each getter returns the real value the first time and a different one
  // after that; reads counts them.
  const counted = (values) => {
    const reads = { selected: 0, candidates: 0 };
    const d = {
      type: 'route_decision',
      get selected() {
        reads.selected += 1;
        return reads.selected === 1 ? values.selected : Symbol('changed');
      },
      get candidates() {
        reads.candidates += 1;
        return reads.candidates === 1 ? values.candidates : null;
      },
    };
    return { d, reads };
  };
  // validate: an invalid selected id is reported before candidates are read.
  for (const selected of ['missing.agent', '', ['a.agent']]) {
    const run = counted({ selected, candidates: [] });
    assert.equal(validateRouteDecisionV1(run.d, ab).ok, false);
    assert.deepEqual(
      run.reads,
      { selected: 1, candidates: 0 },
      String(selected)
    );
  }
  // validate: candidates are checked with Array.isArray and then iterated.
  let run = counted({
    selected: 'a.agent',
    candidates: [{ agentId: 'b.agent', score: 0.5 }],
  });
  assert.deepEqual(validateRouteDecisionV1(run.d, ab), { ok: true });
  assert.deepEqual(run.reads, { selected: 1, candidates: 1 });
  // select: a registered selected id is returned without reading candidates,
  // and without a second read of selected.
  run = counted({ selected: 'a.agent', candidates: [] });
  assert.deepEqual(select(run.d, ab), {
    agentId: 'a.agent',
    reason: 'selected',
  });
  assert.deepEqual(run.reads, { selected: 1, candidates: 0 });
  // select: candidates are read once when selected is not registered.
  run = counted({
    selected: 'missing.agent',
    candidates: [{ agentId: 'b.agent', score: 0.5 }],
  });
  assert.deepEqual(select(run.d, ab), {
    agentId: 'b.agent',
    reason: 'top_candidate',
  });
  assert.deepEqual(run.reads, { selected: 1, candidates: 1 });
  // A getter that throws is not reached when its value is not needed.
  const noCandidates = {
    type: 'route_decision',
    selected: 'a.agent',
    get candidates() {
      throw new Error('candidates was read');
    },
  };
  assert.deepEqual(select(noCandidates, ab), {
    agentId: 'a.agent',
    reason: 'selected',
  });
  const badSelected = {
    type: 'route_decision',
    selected: 'missing.agent',
    get candidates() {
      throw new Error('candidates was read');
    },
  };
  assert.deepEqual(validateRouteDecisionV1(badSelected, ab), {
    ok: false,
    error: 'selected agent is not registered: missing.agent',
  });
  // candidates: agentId is read once in validate and in select. Each candidate
  // has its own counter, so it returns its own id on its first read and a
  // Symbol on any later one.
  const reads = { validateId: 0, selectId: 0, selectScore: 0 };
  const candidate = (counter, id, score) => {
    let own = 0;
    return {
      get agentId() {
        reads[counter] += 1;
        own += 1;
        return own === 1 ? id : Symbol('changed');
      },
      get score() {
        if (score === undefined) throw new Error('score was read');
        reads.selectScore += 1;
        return score;
      },
    };
  };
  const resetReads = () => {
    reads.validateId = 0;
    reads.selectId = 0;
    reads.selectScore = 0;
  };
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('a.agent', [candidate('validateId', 'b.agent', 0.5)]),
      ab
    ),
    { ok: true }
  );
  assert.equal(reads.validateId, 1);
  assert.equal(reads.selectScore, 0);

  // select, three candidates: two registered and one with a valid id that is
  // not in the registry. Each score of a registered candidate is read once; the
  // other one is never read (it throws).
  resetReads();
  assert.deepEqual(
    select(
      decision('missing.agent', [
        candidate('selectId', 'a.agent', 0.1),
        candidate('selectId', 'unregistered.agent'),
        candidate('selectId', 'b.agent', 0.5),
      ]),
      ab
    ),
    { agentId: 'b.agent', reason: 'top_candidate' }
  );
  assert.equal(reads.selectId, 3);
  assert.equal(reads.selectScore, 2);

  // select, one registered candidate among several: its score cannot change
  // the result, so no score is read.
  resetReads();
  assert.deepEqual(
    select(
      decision('missing.agent', [
        candidate('selectId', 'unregistered.agent'),
        candidate('selectId', 'b.agent', 0.5),
      ]),
      ab
    ),
    { agentId: 'b.agent', reason: 'top_candidate' }
  );
  assert.equal(reads.selectId, 2);
  assert.equal(reads.selectScore, 0);

  // select, a single registered candidate whose score getter throws.
  resetReads();
  assert.deepEqual(
    select(decision('missing.agent', [candidate('selectId', 'a.agent')]), ab),
    { agentId: 'a.agent', reason: 'top_candidate' }
  );
  assert.equal(reads.selectId, 1);

  // select, no registered candidate: no score is read, routing falls back.
  resetReads();
  assert.deepEqual(
    select(
      decision('missing.agent', [
        candidate('selectId', 'unregistered.agent'),
        candidate('selectId', 'other.agent'),
      ]),
      ab,
      { fallbackAgentId: 'b.agent' }
    ),
    { agentId: 'b.agent', reason: 'fallback' }
  );
  assert.equal(reads.selectId, 2);
});

test('valid decisions keep routing as before and are not mutated', () => {
  const candidates = [
    { agentId: 'support.agent', score: 0.2 },
    { agentId: 'billing.agent', score: 0.5 },
  ];
  const d = decision('missing.agent', candidates);
  const snapshot = structuredClone(d);
  assert.deepEqual(select(d), {
    agentId: 'billing.agent',
    reason: 'top_candidate',
  });
  assert.deepEqual(d, snapshot);
  assert.equal(d.candidates, candidates);
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('support.agent', [{ agentId: 'billing.agent', score: 0.5 }]),
      registry
    ),
    { ok: true }
  );
  assert.deepEqual(
    select(
      decision('support.agent', [{ agentId: 'billing.agent', score: 0.5 }])
    ),
    { agentId: 'support.agent', reason: 'selected' }
  );
  const bare = Object.assign(Object.create(null), registry);
  assert.deepEqual(select(decision('billing.agent', []), bare), {
    agentId: 'billing.agent',
    reason: 'selected',
  });
  assert.deepEqual(
    select(decision('missing.agent', []), registry, {
      fallbackAgentId: 'support.agent',
    }),
    { agentId: 'support.agent', reason: 'fallback' }
  );
  assert.deepEqual(
    validateRouteDecisionV1(
      decision('support.agent', [
        { agentId: 'billing.agent', score: 0.5 },
        { agentId: 'billing.agent', score: 0.4 },
      ]),
      registry
    ),
    { ok: false, error: 'duplicate candidate agentId: billing.agent' }
  );
});

test('route selection and validation never call localeCompare', (t) => {
  const reg = {
    'zane.agent': agent('zane.agent'),
    '\u00e4dia.agent': agent('\u00e4dia.agent'),
  };
  const candidates = [
    { agentId: '\u00e4dia.agent', score: 0.5 },
    { agentId: 'zane.agent', score: 0.5 },
  ];
  const localeCompare = t.mock.method(String.prototype, 'localeCompare');
  select(decision('missing.agent', candidates), reg);
  select(decision('missing.agent', []), reg);
  validateRouteDecisionV1(decision('zane.agent', candidates), reg);
  assert.equal(localeCompare.mock.callCount(), 0);
});
