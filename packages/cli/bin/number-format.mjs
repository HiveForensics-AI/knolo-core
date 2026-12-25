// The formats that a file names only by their number. Excel shows 14 and 22 in
// the way of each computer. Here they are written so that all can read them.
export const BUILT_IN_FORMATS = {
  0: 'General',
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  14: 'yyyy-mm-dd',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'yyyy-mm-dd h:mm',
  37: '#,##0;(#,##0)',
  38: '#,##0;(#,##0)',
  39: '#,##0.00;(#,##0.00)',
  40: '#,##0.00;(#,##0.00)',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mm:ss.0',
  48: '##0.0E+0',
};

const PART =
  /"(?<quoted>[^"]*)"|\\(?<escaped>.)|(?<space>_.)|\*.|\[\$(?<currency>[^\]-]*)[^\]]*\]|\[(?<elapsed>h+|m+|s+)\]|\[(?<condition>[<>=]+[^\]]+)\]|\[[^\]]*\]|(?<half>AM\/PM|A\/P)|(?<general>General|@)|(?<date>y+|m+|d+|h+|s+(?:\.0+)?)|(?<exponent>E[+-]0+)|(?<digit>[0#?])|(?<point>\.)|(?<comma>,)|(?<end>;)|(?<other>[^])/giu;
const TEXTS = new Set(['quoted', 'escaped', 'currency', 'other']);

const names = (list) => list.trim().split(/\s+/u);
const MONTHS = names(`January February March April May June July August
  September October November December`);
const WEEKDAYS = names(`Sunday Monday Tuesday Wednesday Thursday Friday
  Saturday`);
const DAY = 86_400_000;
// Excel counts February 29, 1900, a day that never was.
const LEAP_DAY = 60;
// Excel knows the days until the end of the year 9999.
const DAYS = 2_958_466;

/**
 * Returns a function that writes a number as Excel shows it with a format such
 * as `#,##0.00`. Dates are numbers too. They count from 1900, or from 1904.
 */
export function numberFormat(code, { is1904 = false } = {}) {
  // Excel takes 255 characters. A longer format can only be there to be slow.
  const sections = readSections(code.slice(0, 255), is1904);
  return (value) => {
    const applies = ({ condition }) => condition(value);
    return (sections.find(applies) ?? sections[0]).write(value);
  };
}

/**
 * The sections are for positive numbers, for negative ones, for zero, and with
 * `@` for text.
 */
function readSections(code, is1904) {
  const sections = [{ parts: [] }];
  for (const { groups } of code.matchAll(PART)) {
    const [type, text] =
      Object.entries(groups).find(([, match]) => match !== undefined) ?? [];
    if (type === 'end') sections.push({ parts: [] });
    else if (type === 'condition') sections.at(-1).condition = text;
    else if (type) sections.at(-1).parts.push({ type, text });
  }
  const forNumbers = sections.filter(
    ({ parts }, index) => index === 0 || !parts.some(({ text }) => text === '@')
  );
  return forNumbers
    .slice(0, 3)
    .map(({ parts, condition }, index, { length }) => {
      const write = parts.some(isUnit)
        ? dateWriter(parts, is1904)
        : numberWriter(parts);
      // The second section writes its own minus sign, or brackets.
      const hasSign = index === 1 && !condition;
      return {
        condition: condition
          ? readCondition(condition)
          : [
              (value) =>
                value > 0 || (value === 0 && length === 2) || length < 2,
              (value) => value < 0 || length === 2,
              () => true,
            ][index],
        write: (value) =>
          value < 0 && !hasSign ? `-${write(-value)}` : write(Math.abs(value)),
      };
    });
}

/** Part of a date or time. */
function isUnit({ type }) {
  return type === 'date' || type === 'elapsed';
}

function readCondition(condition) {
  const [, operator, text] = /^([<>=]+)(.*)$/u.exec(condition);
  const limit = Number(text);
  return (value) =>
    (operator.includes('<') && value < limit) ||
    (operator.includes('>') && value > limit) ||
    (operator.includes('=') && value === limit);
}

/** The whole number, or as many digits as Excel keeps. */
function plainNumber(value) {
  return String(Number(value.toPrecision(15)));
}

function numberWriter(parts) {
  const signs = parts.map(({ type, text }) => {
    if (type === 'digit' || type === 'point' || type === 'comma') return text;
    return type === 'other' && /[%/]/u.test(text) ? text : '';
  });
  // Such as `$#,##0.0,,"M"`, without what is only text.
  const [, whole, thousands, places] = /^([^.]*?)(,*)(?:\.([^.]*).*)?$/su.exec(
    signs.join('').replaceAll('%', '')
  );
  // `# ?/?` is a fraction. The number says the same.
  if (whole.includes('/')) return plainNumber;

  const count = (text, sign) => text.split(sign).length - 1;
  const hundreds = signs.filter((sign) => sign === '%').length;
  // A comma after the last digit divides by 1000.
  const scale =
    100 ** hundreds / 1000 ** (thousands.length + count(places ?? '', ','));
  const decimals = (places ?? '').replaceAll(',', '');
  const digits = new Intl.NumberFormat('en-US', {
    useGrouping: whole.includes(','),
    // `Intl` takes a number from 1 to 21 here.
    minimumIntegerDigits: Math.min(Math.max(count(whole, '0'), 1), 21),
    minimumFractionDigits: decimals.lastIndexOf('0') + 1,
    maximumFractionDigits: decimals.length,
  });
  const exponent = parts.find(({ type }) => type === 'exponent')?.text;

  return (value) => {
    const [number, power] = exponent
      ? value.toExponential(decimals.length).split('e')
      : [digits.format(value * scale)];
    let [left, right] = number.split('.');
    if (left === '0' && !whole.includes('0')) left = '';
    // Text can be between the digits, as in `000-0000`. Digits without a place
    // of their own go to the first one.
    let slots = whole.replaceAll(',', '').length;
    let start = 0;
    return parts
      .map(({ type, text }) => {
        if (TEXTS.has(type)) return text;
        if (type === 'space') return ' ';
        if (type === 'general') return plainNumber(value);
        if (type === 'point' && right) return `.${right}`;
        if (type === 'exponent') return powerText(power, exponent);
        if (type !== 'digit' || slots === 0) return '';
        slots -= 1;
        const end = Math.max(left.length - slots, start);
        const slot = left.slice(start, end);
        start = end;
        return slot;
      })
      .join('');
  };
}

function powerText(power, exponent) {
  const sign = power[0] === '-' || exponent[1] === '+' ? power[0] : '';
  return `E${sign}${power.slice(1).padStart(exponent.length - 2, '0')}`;
}

function dateWriter(parts, is1904) {
  const units = parts.filter(isUnit).map(({ text }) => text.toLowerCase());
  // An `m` next to hours or seconds is minutes.
  const roles = units.map((text, index) => {
    const isMinutes =
      text[0] === 'm' &&
      (units[index - 1]?.[0] === 'h' || units[index + 1]?.[0] === 's');
    return isMinutes ? 'minutes' : text[0];
  });
  const isHalved = parts.some(({ type }) => type === 'half');
  const precision = units.some((text) => text.includes('.')) ? 1 : 1000;

  return (value) => {
    if (value >= DAYS) return plainNumber(value);
    const time = Math.round((value * DAY) / precision) * precision;
    const dayZero = is1904
      ? Date.UTC(1904, 0, 1)
      : Date.UTC(1899, 11, value < LEAP_DAY ? 31 : 30);
    const date = new Date(dayZero + time);
    let unit = 0;
    return parts
      .map((part) => {
        const { type, text } = part;
        if (type === 'half')
          return text.split('/')[date.getUTCHours() < 12 ? 0 : 1];
        if (!isUnit(part))
          return TEXTS.has(type) || type === 'comma' || type === 'point'
            ? text
            : '';
        const role = roles[unit];
        unit += 1;
        return type === 'elapsed'
          ? padded(Math.floor(time / ELAPSED[role]), text)
          : unitText(role, text, date, isHalved);
      })
      .join('');
  };
}

const ELAPSED = { h: 3_600_000, m: 60_000, minutes: 60_000, s: 1000 };

function unitText(role, text, date, isHalved) {
  const month = date.getUTCMonth();
  const hours = date.getUTCHours();
  switch (role) {
    case 'y':
      return String(date.getUTCFullYear()).slice(text.length > 2 ? 0 : -2);
    case 'm':
      return nameOrNumber(MONTHS[month], month + 1, text);
    case 'd':
      return nameOrNumber(WEEKDAYS[date.getUTCDay()], date.getUTCDate(), text);
    case 'h':
      return padded(isHalved ? hours % 12 || 12 : hours, text);
    case 'minutes':
      return padded(date.getUTCMinutes(), text);
    default: {
      const [seconds, fraction = ''] = text.split('.');
      const rest = String(date.getUTCMilliseconds()).padStart(3, '0');
      return `${padded(date.getUTCSeconds(), seconds)}${fraction && `.${rest.slice(0, fraction.length)}`}`;
    }
  }
}

function padded(number, { length }) {
  return String(number).padStart(length, '0');
}

/** `mm` is a number, `mmm` a short name, and `mmmm` a long one. */
function nameOrNumber(name, number, text) {
  if (text.length < 3) return padded(number, text);
  return text.length === 3 ? name.slice(0, 3) : name;
}
