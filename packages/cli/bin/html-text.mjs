import { fenced } from './fenced-code.mjs';

const words = (list) => new Set(list.trim().split(/\s+/u));

const VOID = words(
  'area base br col embed hr img input link meta param source track wbr'
);
// These hold no tags. They end at the first closing tag with their name.
const RAW_TEXT = words('script style title textarea iframe noembed noframes');
// Scripts, controls, media, and the parts of a page around its content.
const LEFT_OUT = new Set([
  ...RAW_TEXT,
  ...words(`noscript template svg canvas audio video object button select
    datalist dialog nav footer search`),
]);
const LEFT_OUT_ROLES = words('navigation contentinfo search');

const PARAGRAPHS = words(`address article aside blockquote details dl fieldset
  figure form h1 h2 h3 h4 h5 h6 header hgroup hr main menu ol p pre section
  table ul`);
const LINES = words(`body caption center dd div dt figcaption html legend li
  summary tbody td tfoot th thead tr`);
const BLOCKS = new Set([...PARAGRAPHS, ...LINES]);
const LISTS = words('ul ol menu');
const HEADINGS = words('h1 h2 h3 h4 h5 h6');

// HTML can omit some closing tags. An opening tag in `by` closes the innermost
// element in `closes`, unless that one is outside an element in `within`.
const CELLS = words('table td th caption template');
const IMPLIED = [
  { by: words('li'), closes: words('li'), within: LISTS },
  { by: words('dt dd'), closes: words('dt dd'), within: words('dl') },
  { by: words('td th'), closes: words('td th'), within: words('tr table') },
  { by: words('tr'), closes: words('tr'), within: words('table') },
  {
    by: words('thead tbody tfoot'),
    closes: words('thead tbody tfoot'),
    within: words('table'),
  },
  { by: BLOCKS, closes: words('p'), within: CELLS },
];

// Browsers stop nesting here too. Broken pages can open far more elements.
const MAX_DEPTH = 512;

/**
 * Read an HTML page as text, with Markdown for headings, lists, and code. The
 * pages of a book are XHTML, and they do not start with their title.
 */
export function htmlText(html, { isBook = false } = {}) {
  const page = new PageText();
  const open = [];
  let title = '';
  const isLeftOut = () => open.at(-1)?.leftOut ?? false;
  const close = (names, within) => {
    const depth = open.findLastIndex(
      ({ name }) => names.has(name) || within.has(name)
    );
    if (depth < 0 || !names.has(open[depth].name)) return;
    while (open.length > depth) page.leave(open.pop());
  };

  for (const token of tokens(html.replace(/\r\n?/gu, '\n'), isBook)) {
    const { type, name, text, attributes } = token;
    if (type === 'text') {
      if (!isLeftOut()) page.write(decodeReferences(text));
    } else if (type === 'close') {
      const { within } = IMPLIED.find(({ by }) => by.has(name)) ?? {};
      if (name === 'table') close(words(name), new Set());
      else if (HEADINGS.has(name)) close(HEADINGS, CELLS);
      else close(words(name), LEFT_OUT.has(name) ? CELLS : (within ?? BLOCKS));
      // A stray `</p>` is an empty paragraph.
      if (name === 'p' && !isLeftOut()) page.separate(name);
    } else {
      for (const { by, closes, within } of IMPLIED)
        if (by.has(name)) close(closes, within);
      if (name === 'title' && !isLeftOut())
        title ||= decodeReferences(text).replace(/\s+/gu, ' ').trim();
      const leftOut = isLeftOut() || isAroundContent(name, attributes);
      const element = { name, attributes, leftOut };
      page.enter(element);
      const isEmpty =
        VOID.has(name) ||
        RAW_TEXT.has(name) ||
        // `<path />` in `<svg>` has no closing tag.
        ((leftOut || isBook) && token.selfClosing) ||
        open.length === MAX_DEPTH;
      if (isEmpty) page.leave(element);
      else open.push(element);
    }
    if (page.isComplete) break;
  }
  while (open.length > 0) page.leave(open.pop());
  return page.toString(isBook ? '' : title);
}

/** Decode the bytes of a page with the encoding that it declares. */
export function decodeHtml(bytes) {
  const head = bytes.subarray(0, 1024).toString('latin1');
  const label = /<meta\s[^>]*?charset\s*=\s*["']?([\w:-]+)/iu.exec(head)?.[1];
  const hasUtf8Mark = head.startsWith('\u00ef\u00bb\u00bf');
  // A page is not UTF-16 if its declaration can be read as ASCII.
  if (label && !hasUtf8Mark && !/^utf-?16/iu.test(label)) {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // The label names no known encoding.
    }
  }
  return new TextDecoder().decode(bytes);
}

function isAroundContent(name, attributes) {
  const role = attributes.get('role');
  return (
    LEFT_OUT.has(name) ||
    LEFT_OUT_ROLES.has(role) ||
    attributes.get('aria-hidden') === 'true' ||
    // A page hides all its tab panels but one. They are all content.
    (attributes.has('hidden') && role !== 'tabpanel')
  );
}

/** Lays out the text of a page while its elements open and close. */
class PageText {
  /** The main part of the page has ended. */
  isComplete = false;
  #text = '';
  #hasTitle = false;
  // What goes before the next text.
  #breaks = 0;
  #space = false;
  #marker = '';
  #borders = 0;
  // The open elements that change how text is laid out.
  #main;
  #code;
  #link;
  #lists = [];
  #cells = 0;
  #rowStart = 0;

  enter(element) {
    const { name, attributes, leftOut } = element;
    if (leftOut) return;
    if (!this.#main && (name === 'main' || attributes.get('role') === 'main')) {
      this.#main = element;
      this.#text = '';
      this.#hasTitle = false;
    }
    if (BLOCKS.has(name)) this.separate(name);
    if (name === 'img' && attributes.get('alt')) {
      this.write(` ${attributes.get('alt')} `);
    } else if (this.#code) {
      if (name === 'br') this.#code.text += '\n';
      if (name === 'code') this.#code.language ||= languageOf(attributes);
    } else if (name === 'pre') {
      this.#code = { element, text: '', language: languageOf(attributes) };
    } else if (name === 'br') {
      this.#breaks = Math.min(this.#breaks + 1, 2);
    } else if (name === 'a') {
      this.#link = { hasText: false };
    } else if (HEADINGS.has(name)) {
      element.start = this.#text.length;
      this.#marker = `${'#'.repeat(Number(name[1]))} `;
    } else if (LISTS.has(name)) {
      this.#lists.push({ isOrdered: name === 'ol', length: 0 });
    } else if (name === 'li') {
      const list = this.#lists.at(-1) ?? { length: 0 };
      list.length += 1;
      const indent = '  '.repeat(Math.max(this.#lists.length - 1, 0));
      this.#marker = `${indent}${list.isOrdered ? `${list.length}.` : '-'} `;
    } else if (name === 'tr') {
      this.#rowStart = this.#text.length;
      this.#borders = -1;
    } else if (name === 'td' || name === 'th') {
      this.#cells += 1;
      this.#borders += 1;
      if (this.#text.length > this.#rowStart) this.#breaks = 0;
    }
  }

  leave(element) {
    const { name, leftOut } = element;
    if (leftOut) return;
    if (this.#code?.element === element) {
      const { text, language } = this.#code;
      this.#code = undefined;
      const code = text.replace(/^(?:[^\S\n]*\n)+/u, '').trimEnd();
      if (code) this.#append(fenced(code, language));
    } else if (!this.#code) {
      if (name === 'a') this.#link = undefined;
      else if (HEADINGS.has(name) || name === 'li') this.#marker = '';
      else if (LISTS.has(name)) this.#lists.pop();
      else if (name === 'tr') this.#borders = 0;
      else if (name === 'td' || name === 'th') this.#cells -= 1;
      if (name === 'h1') this.#hasTitle ||= this.#text.length > element.start;
    }
    if (BLOCKS.has(name)) this.separate(name);
    if (this.#main === element) this.isComplete = true;
  }

  write(text) {
    const visible = text.replace(/[\u00ad\u200b]/gu, '');
    if (this.#code) {
      this.#code.text += visible.replaceAll('\u00a0', ' ');
      return;
    }
    const value = visible.replace(/\s+/gu, ' ');
    if (value.startsWith(' ')) this.#space = true;
    if (!value.trim()) return;
    if (this.#link && !this.#link.hasText) {
      // Documentation tools add a link with such a sign to each heading.
      if (/^[#\u00a7\u00b6\u{1f517}]$/u.test(value.trim())) {
        this.#space = true;
        return;
      }
      this.#link.hasText = true;
    }
    this.#append(value.trim());
    this.#space = value.endsWith(' ');
  }

  separate(name) {
    if (this.#code) {
      const { text } = this.#code;
      if (text && !text.endsWith('\n')) this.#code.text += '\n';
    } else if (!this.#marker) {
      const isApart =
        PARAGRAPHS.has(name) && this.#lists.length + this.#cells === 0;
      this.#breaks = Math.max(this.#breaks, isApart ? 2 : 1);
    }
  }

  toString(title) {
    const text = this.#text.trim();
    return text && title && !this.#hasTitle ? `# ${title}\n\n${text}` : text;
  }

  #append(text) {
    if (this.#text) {
      if (this.#breaks) this.#text += '\n'.repeat(this.#breaks);
      else if (this.#space || this.#borders > 0) this.#text += ' ';
    }
    if (this.#borders > 0) this.#text += '| '.repeat(this.#borders);
    this.#text += this.#marker + text;
    this.#breaks = 0;
    this.#space = false;
    this.#marker = '';
    this.#borders = 0;
  }
}

function languageOf(attributes) {
  const name = /(?:^|\s)lang(?:uage)?-([\w+#.-]+)/u;
  return name.exec(attributes.get('class') ?? '')?.[1] ?? '';
}

const NOT_AN_ELEMENT =
  /<!--(?:-?>|[^]*?(?:--!?>|$))|<(?:[!?]|\/(?![a-z]))[^>]*>?/iuy;
const TAG = /<(\/?)([a-z][^\s/>]*)/iuy;
const ATTRIBUTE =
  /[\s/]*(?:(\/?>)|([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?)/uy;

function matchAt(pattern, text, index) {
  pattern.lastIndex = index;
  return pattern.exec(text);
}

function* tokens(html, isXhtml) {
  let index = 0;
  let written = 0;
  while (index < html.length) {
    const start = html.indexOf('<', index);
    if (start < 0) break;
    const other = matchAt(NOT_AN_ELEMENT, html, start);
    const tag = other ? null : matchAt(TAG, html, start);
    if (!other && !tag) {
      index = start + 1;
      continue;
    }
    if (start > written)
      yield { type: 'text', text: html.slice(written, start) };
    if (other) {
      index = written = start + other[0].length;
      continue;
    }
    const name = tag[2].toLowerCase();
    const attributes = new Map();
    index = start + tag[0].length;
    let end;
    while (end === undefined) {
      const match = matchAt(ATTRIBUTE, html, index);
      // The file ends inside the tag.
      if (!match) return;
      const [whole, close, key, ...values] = match;
      index += whole.length;
      if (close) end = whole;
      else if (!attributes.has(key.toLowerCase())) {
        const value = values.find((item) => item !== undefined) ?? '';
        attributes.set(key.toLowerCase(), decodeReferences(value));
      }
    }
    const token = { type: tag[1] ? 'close' : 'open', name, attributes };
    token.selfClosing = end.endsWith('/>');
    if (token.type === 'open' && RAW_TEXT.has(name)) {
      const closing = new RegExp(`</${name}(?=[\\s/>])`, 'giu');
      const isEmpty = isXhtml && token.selfClosing;
      const stop = isEmpty
        ? index
        : (matchAt(closing, html, index)?.index ?? html.length);
      token.text = html.slice(index, stop);
      index = stop;
    }
    written = index;
    yield token;
  }
  if (written < html.length) yield { type: 'text', text: html.slice(written) };
}

// The characters of HTML 4 and the ASCII ones. A number is the code point of
// the name after it, and the next names count up from there.
const REFERENCES = new Map();
let codePoint = 0;
for (const word of words(`
  9 Tab NewLine 33 excl quot num dollar percnt amp apos lpar rpar ast plus
  comma 46 period sol 58 colon semi lt equals gt quest commat 91 lsqb bsol
  rsqb 95 lowbar grave 123 lcub verbar rcub 160 nbsp iexcl cent pound curren
  yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3
  acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest
  Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml
  Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times
  Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc
  atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc
  iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute
  ucirc uuml yacute thorn yuml 338 OElig oelig 352 Scaron scaron 376 Yuml 402
  fnof 710 circ 732 tilde 913 Alpha Beta Gamma Delta Epsilon Zeta Eta Theta
  Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho 931 Sigma Tau Upsilon Phi Chi Psi
  Omega 945 alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu
  nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega 977 thetasym
  upsih 982 piv 8194 ensp emsp 8201 thinsp 8204 zwnj zwj lrm rlm 8211 ndash
  mdash 8216 lsquo rsquo sbquo 8220 ldquo rdquo bdquo 8224 dagger Dagger bull
  8230 hellip 8240 permil 8242 prime Prime 8249 lsaquo rsaquo 8254 oline 8260
  frasl 8364 euro 8465 image 8472 weierp 8476 real 8482 trade 8501 alefsym
  8592 larr uarr rarr darr harr 8629 crarr 8656 lArr uArr rArr dArr hArr 8704
  forall 8706 part exist 8709 empty 8711 nabla isin notin 8715 ni 8719 prod
  8721 sum minus 8727 lowast 8730 radic 8733 prop infin 8736 ang 8743 and or
  cap cup int 8756 there4 8764 sim 8773 cong 8776 asymp 8800 ne equiv 8804 le
  ge 8834 sub sup nsub 8838 sube supe 8853 oplus 8855 otimes 8869 perp 8901
  sdot 8968 lceil rceil lfloor rfloor 9001 lang rang 9674 loz 9824 spades 9827
  clubs 9829 hearts diams 10003 check 10007 cross 91 lbrack 93 rbrack 123
  lbrace 125 rbrace 124 vert 8208 hyphen 8203 ZeroWidthSpace
`)) {
  if (/^\d+$/u.test(word)) codePoint = Number(word);
  else REFERENCES.set(word, codePoint++);
}

// What browsers read for the numbers 128 to 159.
const WINDOWS_1252 =
  '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f' +
  '\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';

function decodeReferences(text) {
  if (!text.includes('&')) return text;
  return text.replace(
    /&(?:#x([\da-f]+)|#(\d+)|([a-z][a-z\d]*))(;?)/giu,
    (reference, hex, decimal, name, semicolon) => {
      if (!name) return character(hex ? parseInt(hex, 16) : Number(decimal));
      const code = REFERENCES.get(name);
      // Old pages can omit the semicolon, but only for these.
      const isOld =
        code < 256 && (code > 159 || /^(?:amp|[lg]t|quot)$/u.test(name));
      return code && (semicolon || isOld) ? character(code) : reference;
    }
  );
}

function character(code) {
  if (code > 127 && code < 160) return WINDOWS_1252[code - 128];
  const isInvalid =
    !code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff);
  return isInvalid ? '\ufffd' : String.fromCodePoint(code);
}
