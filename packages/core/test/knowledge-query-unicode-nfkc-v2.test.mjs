import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  KNOWLEDGE_TEXT_QUERY_MATCHERS_V1,
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';
import {
  collapseUnicode17WhiteSpace,
  foldUnicodeNfkcCasefoldV2,
  isUnicode17WordCodePoint,
} from '../dist/unicode_nfkc_casefold_v2.js';

const V2 = 'unicode-nfkc-v2';
const encoder = new TextEncoder();
const fixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/text-query-unicode-nfkc-v2.json', import.meta.url),
    'utf8'
  )
);

function imageOf(documents) {
  return createKnowledgeImageV5({
    objects: Object.entries(documents).map(([name, doc]) => ({
      kind: 'chunk',
      bytes: encoder.encode(typeof doc === 'string' ? doc : doc.text),
      meta: typeof doc === 'string' ? { name } : { name, path: doc.path },
    })),
  });
}

function plan(terms, { matcher = V2, mode = 'any', limit = 10 } = {}) {
  return {
    version: matcher === V2 ? 2 : 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit,
    textQuery: {
      mode,
      rank: 'relevance',
      terms: terms.map((term) =>
        typeof term === 'string' ? { text: term, phrase: false } : term
      ),
      ...(matcher === undefined ? {} : { matcher }),
    },
  };
}

function names(image, queryPlan) {
  const result = queryKnowledgeImageV5(image, queryPlan);
  verifyKnowledgeQueryResultV5(image, result);
  const byId = new Map(image.objects.map((o) => [o.id, o.meta.name]));
  return result.hits.map((hit) => byId.get(hit.objectId));
}

const phrase = (text) => ({ text, phrase: true });

test('the matcher list is exported and frozen', () => {
  assert.deepEqual([...KNOWLEDGE_TEXT_QUERY_MATCHERS_V1], ['legacy-v1', V2]);
  assert.equal(Object.isFrozen(KNOWLEDGE_TEXT_QUERY_MATCHERS_V1), true);
});

test('unicode-nfkc-v2 output does not depend on the runtime Unicode data', () => {
  // Every code point folded with the runtime's normalize, case mapping and
  // Unicode property regular expressions disabled. The digest is pinned in
  // the fixture, so a different host Unicode version cannot change it.
  const saved = {
    normalize: String.prototype.normalize,
    toLowerCase: String.prototype.toLowerCase,
    toLocaleLowerCase: String.prototype.toLocaleLowerCase,
    toUpperCase: String.prototype.toUpperCase,
  };
  const refuse = () => {
    throw new Error('runtime Unicode data used');
  };
  let digest = 2166136261;
  let words = 0;
  try {
    for (const name of Object.keys(saved)) String.prototype[name] = refuse;
    for (let cp = 0; cp <= 0x10ffff; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      const out = foldUnicodeNfkcCasefoldV2(String.fromCodePoint(cp));
      for (let i = 0; i < out.length; i++)
        digest = Math.imul(digest ^ out.charCodeAt(i), 16777619) >>> 0;
      digest = Math.imul(digest ^ 0xffff, 16777619) >>> 0;
      if (isUnicode17WordCodePoint(cp)) words += 1;
    }
  } finally {
    for (const [name, fn] of Object.entries(saved)) String.prototype[name] = fn;
  }
  assert.equal(digest.toString(16), fixture.allCodePointsFnv1a32);
  assert.equal(words, fixture.unicode17WordCodePoints);
});

test(
  'the frozen tables agree with a Unicode 17.0 runtime',
  { skip: process.versions.unicode !== '17.0' },
  () => {
    const word = /^[\p{L}\p{M}]$/u;
    const space = /^\p{White_Space}$/u;
    for (let cp = 0; cp <= 0x10ffff; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      const s = String.fromCodePoint(cp);
      const folded = foldUnicodeNfkcCasefoldV2(s);
      assert.equal(isUnicode17WordCodePoint(cp), word.test(s), cp.toString(16));
      assert.equal(
        collapseUnicode17WhiteSpace('a' + s + 'b') === 'a b',
        space.test(s),
        cp.toString(16)
      );
      // NFKC_Casefold is closed under NFKC and is already NFC.
      assert.equal(foldUnicodeNfkcCasefoldV2(s.normalize('NFKC')), folded);
      assert.equal(folded.normalize('NFC'), folded, cp.toString(16));
      assert.equal(foldUnicodeNfkcCasefoldV2(folded), folded, cp.toString(16));
    }
  }
);

test('unicode-nfkc-v2 folding rules', () => {
  const fold = foldUnicodeNfkcCasefoldV2;
  // Final sigma folds to sigma, so a word ending in Σ matches either form.
  assert.equal(
    fold('\u039F\u0394\u039F\u03A3.\u0391\u0398\u0397\u039D\u0391\u03A3'),
    '\u03BF\u03B4\u03BF\u03C3.\u03B1\u03B8\u03B7\u03BD\u03B1\u03C3'
  );
  assert.equal(fold('\u03C2'), '\u03C3');
  // Default-ignorables are removed.
  assert.equal(fold('infor\u00ADmation'), 'information');
  assert.equal(fold('a\u2060b\uFEFFc\u034Fd'), 'abcd');
  // The acute accent stays.
  assert.equal(fold('cafe\u0301'), 'caf\u00E9');
  assert.equal(fold('CAF\u00C9'), 'caf\u00E9');
  // Full case folding: U+0130 becomes i + U+0307, and sharp s becomes ss.
  assert.equal(fold('\u0130'), 'i\u0307');
  assert.equal(fold('Stra\u00DFe'), 'strasse');
  // Compatibility forms.
  assert.equal(fold('\uFB01le \uFF26\uFF55\uFF4C\uFF4C'), 'file full');
  // Hangul round-trips through NFD.
  assert.equal(fold('\u1112\u1161\u11AB'), '\uD55C');
  // Line breaks survive folding so the title can split on them.
  assert.equal(fold('A\r\nB\nC'), 'a\r\nb\nc');
});

test('unicode-nfkc-v2 matching of the documented folding cases', () => {
  const image = imageOf({
    greek: '\u039F\u0394\u039F\u03A3.\u0391\u0398\u0397\u039D\u0391\u03A3',
    soft: 'infor\u00ADmation',
    zw: 'zero\u200Bwidth',
    turkish: '\u0130STANBUL',
    accent: 'caf\u00E9',
  });
  assert.deepEqual(names(image, plan(['\u039F\u0394\u039F\u03A3'])), ['greek']);
  assert.deepEqual(names(image, plan(['\u03BF\u03B4\u03BF\u03C2'])), ['greek']);
  assert.deepEqual(names(image, plan(['information'])), ['soft']);
  assert.deepEqual(names(image, plan(['infor'])), []);
  assert.deepEqual(names(image, plan(['zerowidth'])), ['zw']);
  assert.deepEqual(names(image, plan(['\u0130stanbul'])), ['turkish']);
  assert.deepEqual(names(image, plan(['istanbul'])), []);
  assert.deepEqual(names(image, plan(['cafe'])), []);
  assert.deepEqual(names(image, plan(['CAFE\u0301'])), ['accent']);
});

test('unicode-nfkc-v2 applies the UAX #15 Stream-Safe step', () => {
  const fold = foldUnicodeNfkcCasefoldV2;
  // 30 non-starters: plain NFKC_Casefold, the acute composes with a.
  assert.equal(
    fold('a' + '\u0316'.repeat(29) + '\u0301'),
    '\u00E1' + '\u0316'.repeat(29)
  );
  // 31: a CGJ goes before the 31st, blocks composition, and is removed.
  assert.equal(
    fold('a' + '\u0316'.repeat(30) + '\u0301'),
    'a' + '\u0316'.repeat(30) + '\u0301'
  );
  // U+0344 is two non-starters in NFKD.
  assert.equal(
    fold('a' + '\u0316'.repeat(29) + '\u0344'),
    'a' + '\u0316'.repeat(29) + '\u0308\u0301'
  );
  assert.equal(fold('\u0301'.repeat(40)), '\u0301'.repeat(40));
});

test('unicode-nfkc-v2 folds hostile combining runs within fixed time ceilings', () => {
  const fold = foldUnicodeNfkcCasefoldV2;
  const hostile = (units) => 'a' + '\u0301\u0316'.repeat(units / 2);
  fold(hostile(1024));
  const time = (text) => {
    let best = Infinity;
    for (let run = 0; run < 3; run++) {
      const start = performance.now();
      fold(text);
      best = Math.min(best, performance.now() - start);
    }
    return best;
  };
  const t64 = time(hostile(64 * 1024));
  const t128 = time(hostile(128 * 1024));
  // String.prototype.normalize took about 1.14 s on 64 KiB and 4.55 s on
  // 128 KiB of this input (Node 24, ICU 78.3).
  assert.ok(t64 < 300, '64 KiB took ' + t64.toFixed(1) + ' ms');
  assert.ok(t128 < 600, '128 KiB took ' + t128.toFixed(1) + ' ms');
  // Absolute ceilings only: a wall-clock ratio of two short runs flakes under
  // parallel node --test and shared CI runners (19.1 -> 98.8 ms was observed).
  // The same ceilings still reject a quadratic normalize on this input (~4.5 s
  // for 128 KiB under Node 24 / ICU 78).
  // Alternating CCC 230 then 220 so canonicalOrder cannot stay O(n) by luck.
  const joined = 'a' + ('\u0301\u0316'.repeat(12) + '\u200D').repeat(2600);
  const tj = time(joined);
  assert.ok(tj < 600, 'joined runs took ' + tj.toFixed(1) + ' ms');
});

test('unicode-nfkc-v2 treats every Unicode White_Space run as one space', () => {
  const image = imageOf({
    nl: 'alpha\nbeta',
    tab: 'alpha\tbeta',
    nbsp: 'alpha\u00A0beta',
    many: 'alpha \u2003\u3000 beta',
    joined: 'alphabeta',
  });
  for (const term of ['alpha beta', 'alpha\u00A0beta', ' alpha\t\tbeta ']) {
    assert.deepEqual(
      names(image, plan([phrase(term)])).sort(),
      ['many', 'nbsp', 'nl', 'tab'],
      JSON.stringify(term)
    );
  }
  assert.deepEqual(names(image, plan([phrase('alphabeta')])), ['joined']);
});

test('unicode-nfkc-v2 treats digits as word boundaries', () => {
  const image = imageOf({ digits: 'item2cafe3', letters: 'itemxcafe' });
  assert.deepEqual(names(image, plan(['cafe'])), ['digits']);
  assert.deepEqual(names(image, plan(['item'])), ['digits']);
});

test('unicode-nfkc-v2 treats underscore as a word boundary', () => {
  const image = imageOf({ snake: 'snake_cafe_case', camel: 'snakeCafeCase' });
  assert.deepEqual(names(image, plan(['cafe'])), ['snake']);
});

test('unicode-nfkc-v2 counts overlapping phrase matches', () => {
  // Overlapping: five = 4, pairs = 3. Non-overlapping: five = 2, pairs = 3.
  const image = imageOf({
    pairs: 'x\ngo go. go go. go go.',
    five: 'x\ngo go go go go',
  });
  assert.deepEqual(names(image, plan([phrase('go go')])), ['five', 'pairs']);
});

test('unicode-nfkc-v2 boundary code points from Unicode 16, 17 and 18', () => {
  const image = imageOf({
    outlined: 'Plan \u{1CCD6}\u{1CCD7}\u{1CCD8} today',
    cjk: '\u732B\u{33478}',
    future: 'factor \u209D applies',
  });
  assert.deepEqual(names(image, plan(['abc'])), ['outlined']);
  // U+33478 is a Unicode 17.0 ideograph, so the cat is inside a longer word.
  assert.deepEqual(names(image, plan(['\u732B'])), []);
  // U+209D is unassigned in Unicode 17.0: no mapping and not a letter.
  assert.deepEqual(names(image, plan(['w'])), []);
  assert.deepEqual(names(image, plan(['factor'])), ['future']);
});

test('unicode-nfkc-v2 frozen fixture keeps its plan and result roots', () => {
  const image = new Uint8Array(Buffer.from(fixture.image, 'base64'));
  for (const entry of fixture.cases) {
    const result = queryKnowledgeImageV5(image, entry.plan);
    assert.equal(result.planRoot, entry.planRoot, entry.name);
    assert.equal(result.resultRoot, entry.resultRoot, entry.name);
    assert.deepEqual(
      result.hits.map((hit) => fixture.objectNames[hit.objectId]),
      entry.hits,
      entry.name
    );
    verifyKnowledgeQueryResultV5(image, { ...result });
  }
  const byName = Object.fromEntries(fixture.cases.map((c) => [c.name, c.hits]));
  assert.deepEqual([...byName.cafe].sort(), ['digits', 'plain', 'under']);
  assert.deepEqual(byName['caf\u00E9'], ['nfd']);
  assert.deepEqual(byName.odos, ['greek']);
  assert.deepEqual(byName.information, ['soft']);
  assert.deepEqual(byName.infor, []);
  assert.deepEqual(byName.abc, ['outlined']);
  assert.deepEqual(byName.cat, []);
  assert.deepEqual(byName.w, []);
  assert.deepEqual(byName.stream30, ['stream30']);
  assert.deepEqual(byName.stream31, ['stream31']);
  assert.deepEqual(byName.whitespace, ['ws']);
  assert.deepEqual(byName.overlap, ['go5', 'go3x2']);
});

test('textQuery rejects unknown keys and malformed matcher values', () => {
  const image = imageOf({ a: 'cafe' });
  for (const key of ['matchr', 'Matcher', 'textMatcher']) {
    const bad = plan(['cafe']);
    bad.textQuery[key] = V2;
    assert.throws(
      () => queryKnowledgeImageV5(image, bad),
      new RegExp('Unknown V5 text query key "' + key + '"')
    );
  }
  const undef = plan(['cafe']);
  undef.textQuery.matcher = undefined;
  assert.throws(
    () => queryKnowledgeImageV5(image, undef),
    (error) =>
      !(error instanceof TypeError) &&
      /Unsupported V5 text query matcher of type undefined/.test(error.message)
  );
  for (const value of [null, 2, 'UNICODE-NFKC-V2', 'unicode-nfkc-v3']) {
    const bad = plan(['cafe'], { matcher: value });
    assert.throws(
      () => queryKnowledgeImageV5(image, bad),
      /Unsupported V5 text query matcher/
    );
  }
  const hostile = plan(['cafe'], {
    matcher: 'x\u001b[31m\n' + 'y'.repeat(500),
  });
  assert.throws(
    () => queryKnowledgeImageV5(image, hostile),
    (error) =>
      /^Unsupported V5 text query matcher "x\\u001b\[31m\\ny+\.\.\."/.test(
        error.message
      ) &&
      error.message.length < 200 &&
      !/[\u0000-\u001f]/.test(error.message)
  );
});
