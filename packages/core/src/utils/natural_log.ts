/*
 * The algorithm and its constants are from e_log.c of fdlibm:
 *
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 *
 * Developed at SunSoft, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this
 * software is freely granted, provided that this notice
 * is preserved.
 */

const LN2_HIGH = 6.9314718036912381649e-1;
const LN2_LOW = 1.90821492927058770002e-10;
const LG1 = 6.66666666666673513e-1;
const LG2 = 3.999999999940941908e-1;
const LG3 = 2.857142874366239149e-1;
const LG4 = 2.222219843214978396e-1;
const LG5 = 1.818357216161805012e-1;
const LG6 = 1.531383769920937332e-1;
const LG7 = 1.479819860511658591e-1;

// Shared, because a query takes one logarithm for every term of every block.
const view = new DataView(new ArrayBuffer(8));

/**
 * Natural logarithm of a number that is at least 1.
 *
 * JavaScript leaves the last bit of Math.log to the engine. Node 20 to 26 and
 * Firefox return the result of fdlibm. Chrome 156, Deno 2.9, Bun, and the Node
 * 27 alpha do not. V4 receipts hash scores that are made from it, so this
 * returns the fdlibm result in every engine.
 */
export function naturalLog(value: number): number {
  if (!(value > 1) || value === Infinity) return value === 1 ? 0 : value;
  view.setFloat64(0, value);
  const high = view.getUint32(0);
  const fraction = high & 0xfffff;
  // value = 2 ** k * (1 + f), with 1 + f between sqrt(2) / 2 and sqrt(2).
  const carry = (fraction + 0x95f64) & 0x100000;
  const k = (high >>> 20) - 1023 + (carry >>> 20);
  view.setUint32(0, fraction | (carry ^ 0x3ff00000));
  const f = view.getFloat64(0) - 1;
  if ((0xfffff & (2 + fraction)) < 3) {
    const r = f * f * (0.5 - 0.33333333333333333 * f);
    return k * LN2_HIGH - (r - k * LN2_LOW - f);
  }
  const s = f / (2 + f);
  const z = s * s;
  const w = z * z;
  const r =
    z * (LG1 + w * (LG3 + w * (LG5 + w * LG7))) +
    w * (LG2 + w * (LG4 + w * LG6));
  if (fraction >= 0x6147a && fraction <= 0x6b851) {
    const half = 0.5 * f * f;
    return k * LN2_HIGH - (half - (s * (half + r) + k * LN2_LOW) - f);
  }
  return k * LN2_HIGH - (s * (f - r) - k * LN2_LOW - f);
}
