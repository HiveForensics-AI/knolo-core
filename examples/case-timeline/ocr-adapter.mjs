import assert from 'node:assert/strict';
import { ingestPdf, writeSimplePdf } from '@knolo/ingest-pdf';
import { buildCaseTimeline } from '@knolo/case-timeline';

const pdf = writeSimplePdf([{ lines: [] }]);
const withoutOcr = await ingestPdf(pdf);
assert.equal(withoutOcr.pages[0].needsOcr, true);

const ocr = {
  recognizePage() {
    return {
      lines: [
        'RIVERBEND COMMUNITY BANK',
        'Account: ****7788',
        'Page 1 of 1',
        '03/02/2026  CORNER MARKET                       -12.50        87.50',
      ],
    };
  },
};

const withOcr = await ingestPdf(pdf, { ocr });
assert.equal(withOcr.pages[0].ocrApplied, true);
assert.equal(withOcr.pages[0].needsOcr, false);

const build = await buildCaseTimeline([pdf], { ocr });
assert.equal(build.timeline.length, 1);
assert.equal(build.timeline[0].payee, 'CORNER MARKET');
assert.equal(
  build.gaps.some((gap) => gap.code === 'needs-ocr'),
  false
);

console.log(
  JSON.stringify(
    {
      ocrApplied: withOcr.pages[0].ocrApplied,
      payee: build.timeline[0].payee,
      citation: build.timeline[0].locatorString,
    },
    null,
    2
  )
);
