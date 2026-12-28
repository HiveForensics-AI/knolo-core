// SPDX-License-Identifier: Apache-2.0
// These are sample job tickets. Use the dimensions your printer specifies.
export const jobs = [
  ['business card', '名刺', 91, 55],
  ['square sticker', '正方形シール', 50, 50],
  ['bookmark', 'しおり', 48, 148],
  ['postcard', 'はがき', 100, 148],
  ['photo strip', 'フォトストリップ', 51, 152],
  ['folded invitation', '二つ折り招待状', 210, 148],
];

export function chart([name, label, width, height]) {
  const lines = [
    '# ' + name + ' / ' + label,
    'Flat trim / 仕上がり（展開時） ' + width + ' × ' + height + ' mm.',
    'Add bleed on each edge, convert the full size to pixels, then round up once per axis.',
    '各辺に塗り足しを加えてからピクセルに換算し、幅と高さをそれぞれ切り上げます。',
    'px = ceil((trim mm + 2 × bleed mm) × PPI / 25.4)',
    'Sample dimensions. Confirm the job ticket. / 寸法は一例です。入稿仕様を確認してください。',
    '',
    '| Bleed per edge / 塗り足し (mm) | Canvas / 原稿 (mm) | 300 PPI (px) | 350 PPI (px) | 600 PPI (px) |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const bleed of [0, 2, 3]) {
    const w = width + 2 * bleed;
    const h = height + 2 * bleed;
    // 1 / 25.4 = 5 / 127. Keep the numerator integral until the last division.
    const sizes = [300, 350, 600].map((ppi) => {
      const pixels = (mm) => Math.ceil((mm * ppi * 5) / 127);
      return pixels(w) + ' × ' + pixels(h);
    });
    lines.push('| ' + [bleed, w + ' × ' + h, ...sizes].join(' | ') + ' |');
  }
  return lines.join('\n') + '\n';
}
