import path from 'node:path/posix';
import { parseXml } from './xml.mjs';
import { openZip } from './zip.mjs';

// The second one is for files that were saved as "Strict Open XML Document".
const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
const COMPATIBILITY =
  'http://schemas.openxmlformats.org/markup-compatibility/2006';

/** Read a .docx file as text, with Markdown for headings and bullet lists. */
export function wordText(bytes) {
  const zip = openZip(bytes);
  const main = relatedParts(zip, '').officeDocument;
  const root = main && readPart(zip, main);
  const body = root && find(root, 'document', 'body');
  if (!body) throw new Error('No Word document.');
  const parts = relatedParts(zip, main);
  const part = (type) => {
    const element = parts[type] && readPart(zip, parts[type]);
    return element ? find(element, type) : undefined;
  };
  const styles = readStyles(part('styles'));
  const numbering = createNumbering(part('numbering'), styles);
  const notes = { footnotes: part('footnotes'), endnotes: part('endnotes') };
  return new WordText(styles, numbering, notes).read(body);
}

/** Finds the files that a file names, by the last part of the type. */
function relatedParts(zip, name) {
  const { dir, base } = path.parse(name);
  const parts = {};
  const relations = readPart(zip, path.join(dir, '_rels', `${base}.rels`));
  for (const { attributes } of relations?.children[0]?.children ?? []) {
    const { Type: type, Target: target, TargetMode: mode } = attributes ?? {};
    if (!type || !target || mode === 'External') continue;
    parts[type.split('/').at(-1)] ??= path.resolve('/', dir, target).slice(1);
  }
  return parts;
}

function readPart(zip, name) {
  const bytes = zip.read(name);
  if (!bytes) return undefined;
  const root = parseXml(bytes);
  root.children = root.children.filter((child) => typeof child !== 'string');
  return root;
}

/** The name of a Word element, or '' for text and other elements. */
function wordName(node) {
  return WORD_NAMESPACES.has(node.namespace) ? node.name : '';
}

function find(element, ...names) {
  let found = element;
  for (const name of names)
    found = found?.children.find((child) => wordName(child) === name);
  return found;
}

function valueOf(element, ...names) {
  return find(element, ...names)?.attributes.val;
}

function isOn(element, ...names) {
  const found = find(element, ...names);
  return found && !/^(?:0|false|off)$/u.test(found.attributes.val ?? '');
}

/** Returns a function that gives a style with what it inherits. */
function readStyles(root) {
  const elements = new Map();
  for (const child of root?.children ?? [])
    if (wordName(child) === 'style')
      elements.set(child.attributes.styleId, child);
  const styles = new Map();
  const styleOf = (id) => {
    if (styles.has(id)) return styles.get(id);
    // A style that is based on itself gets this empty one.
    styles.set(id, {});
    const element = elements.get(id);
    if (!element) return {};
    const base = styleOf(valueOf(element, 'basedOn'));
    const style = {
      name: valueOf(element, 'name')?.toLowerCase() ?? '',
      outline: valueOf(element, 'pPr', 'outlineLvl') ?? base.outline,
      list: listOf(find(element, 'pPr'), base.list, id),
      isHidden: isOn(element, 'rPr', 'vanish') ?? base.isHidden,
    };
    const heading = /^heading ([1-9])$/u.exec(style.name);
    if (heading) style.outline ??= String(heading[1] - 1);
    if (style.name === 'title') style.outline ??= '0';
    styles.set(id, style);
    return style;
  };
  return styleOf;
}

function listOf(properties, inherited, styleId) {
  const list = properties && find(properties, 'numPr');
  if (!list) return inherited;
  return {
    id: valueOf(list, 'numId') ?? inherited?.id,
    level: valueOf(list, 'ilvl') ?? inherited?.level,
    // The definition of a list names the style of each level.
    styleId: styleId ?? inherited?.styleId,
  };
}

/** Returns a function that counts list items and gives their labels. */
function createNumbering(root, styleOf) {
  const definitions = new Map();
  const byStyle = new Map();
  const lists = new Map();
  for (const child of root?.children ?? []) {
    if (wordName(child) === 'abstractNum') {
      const definition = {
        levels: readLevels(child),
        style: valueOf(child, 'numStyleLink'),
        counts: [],
      };
      definitions.set(child.attributes.abstractNumId, definition);
      const link = valueOf(child, 'styleLink');
      if (link) byStyle.set(link, definition);
    } else if (wordName(child) === 'num') {
      lists.set(child.attributes.numId, {
        definition: valueOf(child, 'abstractNumId'),
        overrides: child.children.filter(
          (item) => wordName(item) === 'lvlOverride'
        ),
        isStarted: false,
      });
    }
  }

  return ({ id, level, styleId }) => {
    const list = lists.get(id);
    let definition = definitions.get(list?.definition);
    if (definition?.style)
      definition =
        byStyle.get(definition.style) ??
        definitions.get(
          lists.get(styleOf(definition.style).list?.id)?.definition
        );
    if (!definition) return undefined;
    const { counts } = definition;
    const levels = [...definition.levels];
    for (const override of list.overrides) {
      const index = Number(override.attributes.ilvl);
      Object.assign(levels, readLevels(override));
      const start = valueOf(override, 'startOverride');
      if (start === undefined) continue;
      levels[index] = { ...levels[index], start: Number(start) };
      if (!list.isStarted) counts.length = Math.min(counts.length, index);
    }
    list.isStarted = true;
    const styled = levels.findIndex(
      (item) => styleId && item?.styleId === styleId
    );
    const depth = Number(level ?? Math.max(styled, 0));
    const current = levels[depth];
    if (!current) return undefined;
    for (let index = 0; index < depth; index += 1)
      counts[index] ??= levels[index]?.start ?? 1;
    counts[depth] =
      counts[depth] === undefined ? current.start : counts[depth] + 1;
    counts.length = depth + 1;
    const label =
      current.format === 'bullet'
        ? '-'
        : current.text.replace(/%([1-9])/gu, (_, number) =>
            formatNumber(
              counts[number - 1] ?? 0,
              current.isLegal ? 'decimal' : levels[number - 1]?.format
            )
          );
    return { depth, label: label.trim(), list: definition };
  };
}

function readLevels(element) {
  const levels = [];
  for (const child of element.children) {
    if (wordName(child) !== 'lvl') continue;
    levels[child.attributes.ilvl] = {
      start: Number(valueOf(child, 'start') ?? 0),
      format: valueOf(child, 'numFmt') ?? 'decimal',
      text: valueOf(child, 'lvlText') ?? '',
      styleId: valueOf(child, 'pStyle'),
      isLegal: isOn(child, 'isLgl'),
    };
  }
  return levels;
}

const ROMAN = [
  ...[1000, 'm', 900, 'cm', 500, 'd', 400, 'cd', 100, 'c', 90, 'xc', 50, 'l'],
  ...[40, 'xl', 10, 'x', 9, 'ix', 5, 'v', 4, 'iv', 1, 'i'],
];

function formatNumber(number, format) {
  switch (format) {
    case 'none':
    case 'bullet':
      return '';
    case 'decimalZero':
      return String(number).padStart(2, '0');
    case 'lowerLetter':
    case 'upperLetter': {
      // After z comes aa, then bb.
      const letter = String.fromCharCode(97 + ((number + 25) % 26));
      const letters = letter.repeat(Math.ceil(number / 26));
      return format === 'upperLetter' ? letters.toUpperCase() : letters;
    }
    case 'lowerRoman':
    case 'upperRoman': {
      let left = number;
      let roman = '';
      for (let index = 0; index < ROMAN.length; index += 2)
        for (; left >= ROMAN[index]; left -= ROMAN[index])
          roman += ROMAN[index + 1];
      return format === 'upperRoman' ? roman.toUpperCase() : roman;
    }
    default:
      return String(number);
  }
}

// Text that was deleted or moved away, codes of fields, and readings that are
// printed above a word.
const LEFT_OUT = new Set(['del', 'moveFrom', 'instrText', 'delText', 'rt']);

class WordText {
  #styleOf;
  #labelOf;
  #notes;
  #blocks = [];
  // Text boxes go after the paragraph that they are in.
  #boxes = [];
  #noteTexts = [];
  // A large first letter is a paragraph of its own.
  #dropCap = '';

  constructor(styleOf, labelOf, notes) {
    this.#styleOf = styleOf;
    this.#labelOf = labelOf;
    this.#notes = notes;
  }

  read(body) {
    this.#readBlocks(body);
    // A note can refer to another one.
    for (const [index, note] of this.#noteTexts.entries()) {
      const text = this.#separately(note);
      if (text) this.#blocks.push({ text: `[${index + 1}] ${text}` });
    }
    return joinBlocks(this.#blocks);
  }

  #separately(element) {
    const blocks = this.#blocks;
    this.#blocks = [];
    this.#readBlocks(element);
    const text = joinBlocks(this.#blocks);
    this.#blocks = blocks;
    return text;
  }

  #readBlocks(parent) {
    for (const element of parent.children) {
      if (typeof element === 'string') continue;
      const name = wordName(element);
      if (name === 'p') this.#readParagraph(element);
      else if (name === 'tbl') this.#readTable(element);
      else if (!LEFT_OUT.has(name)) this.#readBlocks(contentOf(element));
    }
  }

  #readParagraph(element) {
    const properties = find(element, 'pPr');
    const styleId = properties && valueOf(properties, 'pStyle');
    const style = this.#styleOf(styleId);
    const list = listOf(properties, style.list);
    const boxes = this.#boxes;
    this.#boxes = [];
    const content = this.#dropCap + this.#inline(element, style.isHidden);
    this.#dropCap = '';
    const text = content
      .replace(/[^\S\n]+/gu, ' ')
      .replace(/ ?\n ?/gu, '\n')
      .trim();
    const dropCap = properties && find(properties, 'framePr')?.attributes;
    if (/^(?:drop|margin)$/u.test(dropCap?.dropCap ?? '')) {
      this.#dropCap = text;
      this.#boxes = boxes;
      return;
    }
    // Word counts empty items too.
    const item = list && list.id !== '0' ? this.#labelOf(list) : undefined;
    if (text && !/^toc (?:\d|heading)$/u.test(style.name)) {
      const outline =
        (properties && valueOf(properties, 'outlineLvl')) ?? style.outline;
      const isHeading = outline !== undefined && Number(outline) < 9;
      const label = item?.label ? `${item.label} ` : '';
      if (isHeading) {
        const mark = '#'.repeat(Math.min(Number(outline) + 1, 6));
        const number = label === '- ' ? '' : label;
        this.#blocks.push({
          text: `${mark} ${number}${text.replaceAll('\n', ' ')}`,
        });
      } else {
        const indent = label ? '  '.repeat(item.depth) : '';
        this.#blocks.push({
          text: `${indent}${label}${text}`,
          isItem: label !== '',
        });
      }
    }
    for (const box of this.#boxes) this.#readBlocks(box);
    this.#boxes = boxes;
  }

  #inline(parent, isHidden) {
    let text = '';
    for (const element of parent.children) {
      if (typeof element === 'string') continue;
      const name = wordName(element);
      if (LEFT_OUT.has(name) || name === 'pPr' || name === 'rPr') continue;
      if (name === 'txbxContent') {
        this.#boxes.push(element);
      } else if (name === 'r') {
        const style = this.#styleOf(valueOf(element, 'rPr', 'rStyle'));
        if (!(isOn(element, 'rPr', 'vanish') ?? style.isHidden ?? isHidden))
          text += this.#inline(element, isHidden);
      } else if (name === 't') {
        text += textOf(element);
      } else if (element.namespace.endsWith('/math') && element.name === 't') {
        text += ` ${textOf(element)} `;
      } else if (name === 'tab' || name === 'ptab') {
        text += ' ';
      } else if (name === 'br' || name === 'cr') {
        text += '\n';
      } else if (name === 'noBreakHyphen') {
        text += '-';
      } else if (name === 'footnoteReference' || name === 'endnoteReference') {
        text += this.#noteMark(name.replace('Reference', ''), element);
      } else {
        text += this.#inline(contentOf(element), isHidden);
      }
    }
    return text;
  }

  #noteMark(type, reference) {
    const note = this.#notes[`${type}s`]?.children.find(
      (child) =>
        wordName(child) === type &&
        child.attributes.id === reference.attributes.id
    );
    if (!note) return '';
    if (!this.#noteTexts.includes(note)) this.#noteTexts.push(note);
    return `[${this.#noteTexts.indexOf(note) + 1}]`;
  }

  #readTable(table) {
    const rows = [];
    const readRows = (parent) => {
      for (const element of parent.children) {
        if (typeof element === 'string') continue;
        const name = wordName(element);
        if (name === 'tr') rows.push(this.#readRow(element));
        else if (!LEFT_OUT.has(name)) readRows(contentOf(element));
      }
    };
    readRows(table);
    const text = rows.filter((row) => row).join('\n');
    if (text) this.#blocks.push({ text });
  }

  #readRow(row) {
    if (find(row, 'trPr', 'del')) return '';
    const cells = [];
    const readCells = (parent) => {
      for (const element of parent.children) {
        if (typeof element === 'string') continue;
        if (wordName(element) === 'tc')
          cells.push(this.#separately(element).replace(/\n+/gu, '\n'));
        else readCells(contentOf(element));
      }
    };
    readCells(row);
    return cells.some((cell) => cell) ? cells.join(' | ').trim() : '';
  }
}

/** Word writes newer content next to a copy for older versions. */
function contentOf(element) {
  if (element.namespace !== COMPATIBILITY) return element;
  if (element.name !== 'AlternateContent') return element;
  const [first] = element.children.filter((child) => typeof child !== 'string');
  return first ?? element;
}

/** Word ignores spaces around text without `xml:space`, but they are meant. */
function textOf(element) {
  return element.children.filter((child) => typeof child === 'string').join('');
}

function joinBlocks(blocks) {
  return blocks
    .map(({ text, isItem }, index) => {
      if (index === 0) return text;
      return `${isItem && blocks[index - 1].isItem ? '\n' : '\n\n'}${text}`;
    })
    .join('');
}
