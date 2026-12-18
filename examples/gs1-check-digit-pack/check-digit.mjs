// Recompute or verify a GS1 modulo-10 check digit.
// Usage:
//   node check-digit.mjs <full-number>        verify a GTIN or SSCC
//   node check-digit.mjs --data <data-digits> print the check digit
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GTIN_LENGTHS = new Set([8, 12, 13, 14]);

export function gs1CheckDigit(dataDigits) {
  if (typeof dataDigits !== 'string' || !/^[0-9]+$/.test(dataDigits))
    throw new Error('Data digits must be ASCII digits.');
  let sum = 0;
  for (let i = 0; i < dataDigits.length; i += 1) {
    const digit = Number(dataDigits[dataDigits.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Classifies a GS1 identifier without guessing the original GTIN length by
 * stripping zeros. A 14-digit GTIN starting with '0' is reported as a
 * zero-padded 14-digit GTIN representation ('GTIN-14-padded', paddedTo14: true)
 * rather than a native GTIN-14 (which begins with indicator digit 1-9).
 */
export function classifyGs1(digitsStr, totalLength) {
  if (typeof digitsStr !== 'string' || !/^[0-9]+$/.test(digitsStr)) {
    return null;
  }
  const effectiveLength =
    totalLength === undefined ? digitsStr.length : totalLength;
  if (
    typeof effectiveLength !== 'number' ||
    !Number.isSafeInteger(effectiveLength) ||
    (effectiveLength !== digitsStr.length &&
      effectiveLength !== digitsStr.length + 1)
  ) {
    return null;
  }
  if (effectiveLength === 18) {
    return { family: 'SSCC', digits: 18, kind: 'SSCC', paddedTo14: false };
  }
  if (!GTIN_LENGTHS.has(effectiveLength)) {
    return null;
  }
  if (effectiveLength === 14 && digitsStr[0] === '0') {
    return {
      family: 'GTIN',
      digits: 14,
      kind: 'GTIN-14-padded',
      paddedTo14: true,
    };
  }
  return {
    family: 'GTIN',
    digits: effectiveLength,
    kind: `GTIN-${effectiveLength}`,
    paddedTo14: false,
  };
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(path.resolve(process.argv[1]))
    );
  } catch {
    return (
      path.resolve(fileURLToPath(import.meta.url)) ===
      path.resolve(process.argv[1])
    );
  }
}

function main(argv) {
  if (argv[0] === '--data') {
    if (argv.length !== 2) {
      console.log(
        JSON.stringify({
          ok: false,
          reason: 'expected exactly one data-digits argument after --data',
        })
      );
      process.exitCode = 1;
      return;
    }
    const data = argv[1] ?? '';
    const info = classifyGs1(data, data.length + 1);
    if (!/^[0-9]+$/.test(data) || !info) {
      console.log(
        JSON.stringify({
          dataDigits: data,
          ok: false,
          reason:
            'expected 7, 11, 12, 13 or 17 ASCII data digits for GTIN or SSCC',
        })
      );
      process.exitCode = 1;
      return;
    }
    const check = gs1CheckDigit(data);
    console.log(
      JSON.stringify({
        dataDigits: data,
        family: info.family,
        digits: info.digits,
        kind: info.kind,
        paddedTo14: info.paddedTo14,
        checkDigit: check,
        full: `${data}${check}`,
        ok: true,
      })
    );
    return;
  }
  if (argv.length !== 1) {
    console.log(
      JSON.stringify({
        ok: false,
        reason: 'expected exactly one GTIN or SSCC argument',
      })
    );
    process.exitCode = 1;
    return;
  }
  const value = argv[0] ?? '';
  const info = classifyGs1(value, value.length);
  if (!/^[0-9]+$/.test(value) || !info) {
    console.log(
      JSON.stringify({
        input: value,
        ok: false,
        reason:
          'expected a GTIN-8, GTIN-12, GTIN-13, GTIN-14 or SSCC made of ASCII digits',
      })
    );
    process.exitCode = 1;
    return;
  }
  const expected = gs1CheckDigit(value.slice(0, -1));
  const actual = Number(value[value.length - 1]);
  const ok = expected === actual;
  console.log(
    JSON.stringify({
      input: value,
      family: info.family,
      digits: info.digits,
      kind: info.kind,
      paddedTo14: info.paddedTo14,
      expectedCheckDigit: expected,
      actualCheckDigit: actual,
      ok,
    })
  );
  if (!ok) process.exitCode = 1;
}

if (isExecutedDirectly()) {
  main(process.argv.slice(2));
}
