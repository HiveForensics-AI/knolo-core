import { readFileSync } from 'node:fs';
import { verifyCaseTimelineExport } from '@knolo/case-timeline';

const exported = JSON.parse(
  readFileSync('./case-timeline-demo/timeline-export.json', 'utf8')
);
try {
  verifyCaseTimelineExport(exported);
  console.log('VERIFY PASSED');
  console.log(`  transactions  ${exported.timeline.length}`);
  console.log(`  manifestRoot  ${exported.manifestRoot}`);
} catch (error) {
  console.log('VERIFY FAILED');
  console.log(`  ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
