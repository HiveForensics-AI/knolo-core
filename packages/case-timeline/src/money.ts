export function parseMoneyToCents(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const negative =
    trimmed.startsWith('-') || trimmed.startsWith('(') || trimmed.endsWith('-');
  const digits = trimmed.replace(/[^0-9.]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(digits)) return null;
  const [dollars, fraction = ''] = digits.split('.');
  const cents = Number(dollars) * 100 + Number((fraction + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100);
  const remainder = String(absolute % 100).padStart(2, '0');
  return `${sign}${dollars}.${remainder}`;
}

export function isoFromUsDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  return `${match[3]}-${match[1]}-${match[2]}`;
}

export function isoDate(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return isoFromUsDate(value);
}
