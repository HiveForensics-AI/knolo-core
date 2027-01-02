import assert from 'node:assert/strict';
import { citePdfLocator, ingestPdf } from '@knolo/ingest-pdf';
import {
  buildCaseTimeline,
  exportCaseTimeline,
  riverbendJanuaryPdf,
  verifyCaseTimelineExport,
} from '@knolo/case-timeline';

const pdf = riverbendJanuaryPdf();
const ingest = await ingestPdf(pdf);
assert.equal(ingest.pageCount, 2);
assert.ok(ingest.records.length > 0);

const build = await buildCaseTimeline([pdf]);
const exported = exportCaseTimeline(build);
verifyCaseTimelineExport(exported);

const row = exported.timeline.find((entry) => entry.payee === 'ACME PHARMACY');
assert.ok(row);
const page = exported.pages.find(
  (candidate) =>
    candidate.fileSha256 === row.locator.fileSha256 &&
    candidate.page === row.locator.page
);
assert.ok(page);
const cited = citePdfLocator(
  page.text,
  row.locator.charStart,
  row.locator.charEnd
);
assert.equal(cited, row.sourceLine);
assert.match(cited, /ACME PHARMACY/);
assert.match(cited, /-38\.12/);

console.log(
  JSON.stringify(
    {
      transactions: exported.timeline.length,
      citation: row.locatorString,
      citedLine: cited,
      manifestRoot: exported.manifestRoot,
      caveat: exported.caveat,
    },
    null,
    2
  )
);
