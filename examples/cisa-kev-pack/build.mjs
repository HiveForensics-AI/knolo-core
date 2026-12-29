// Rebuild the CISA KEV Pack from the pinned snapshot in
// data/kev-snapshot.json and export the V5 image into verification/.
// Usage: node examples/cisa-kev-pack/build.mjs
//
// The snapshot is the only input. No network access and no model calls: it
// is the official CISA Known Exploited Vulnerabilities catalog (CC0),
// validated against the official schema at collection time by
// tools/build_snapshot.py and pinned by SHA-256 in data/manifest.json.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const snapshotPath = path.join(here, 'data/kev-snapshot.json');
const manifestPath = path.join(here, 'data/manifest.json');
const exportDir = path.join(here, 'verification');

const snapshotBytes = readFileSync(snapshotPath);
const snapshotSha256 = createHash('sha256').update(snapshotBytes).digest('hex');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.snapshotSha256 !== snapshotSha256) {
  throw new Error(
    `Snapshot hash mismatch: manifest ${manifest.snapshotSha256}, actual ${snapshotSha256}. ` +
      'Refusing to build from an unpinned snapshot.'
  );
}
const catalog = JSON.parse(snapshotBytes.toString('utf8'));
const vulns = catalog.vulnerabilities;
if (vulns.length !== manifest.rowCount || catalog.count !== manifest.rowCount) {
  throw new Error(
    `Row count mismatch: manifest ${manifest.rowCount}, snapshot ${vulns.length}.`
  );
}
if (catalog.catalogVersion !== manifest.catalogVersion) {
  throw new Error(
    `Catalog version mismatch: manifest ${manifest.catalogVersion}, ` +
      `snapshot ${catalog.catalogVersion}.`
  );
}

// Deterministic order independent of snapshot row order.
vulns.sort(
  (a, b) =>
    a.vendorProject.localeCompare(b.vendorProject) ||
    b.dateAdded.localeCompare(a.dateAdded) ||
    a.cveID.localeCompare(b.cveID)
);

const work = mkdtempSync(path.join(os.tmpdir(), 'knolo-cisa-kev-pack-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
const skills = path.join(work, 'skills');
const managed = path.join(work, 'managed-skills');
const publisher = path.join(work, 'publisher');
mkdirSync(managed, { recursive: true });
mkdirSync(publisher, { recursive: true });
mkdirSync(exportDir, { recursive: true });

function writeSkill(slug, body) {
  const dir = path.join(skills, slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'SKILL.md'), body);
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const byVendor = new Map();
for (const v of vulns) {
  if (!byVendor.has(v.vendorProject)) byVendor.set(v.vendorProject, []);
  byVendor.get(v.vendorProject).push(v);
}
const ransomwareKnown = vulns.filter(
  (v) => v.knownRansomwareCampaignUse === 'Known'
);
const forensicTriage = vulns.filter((v) => v.forensicTriage === 'Yes');
const dates = vulns.map((v) => v.dateAdded).sort();
const top = (map, n) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n);

writeSkill(
  'overview',
  `# CISA Known Exploited Vulnerabilities catalog — overview

This pack indexes ${vulns.length.toLocaleString('en-US')} vulnerabilities from the CISA Known Exploited Vulnerabilities (KEV) catalog, version ${manifest.catalogVersion} released ${manifest.dateReleased}, snapshot taken ${manifest.snapshotDate}. Every entry is a CVE with reliable evidence of exploitation in the wild, listed by the U.S. Cybersecurity and Infrastructure Security Agency with a required remediation action and a federal due date. Search by CVE ID, vendor, product, or CWE; cite the CVE ID and the catalog version from the matching entry.

## Fields

Each entry carries CVE ID, vendor/project, product, vulnerability name, date added to the catalog, short description, required action, due date, known ransomware campaign use (Known or Unknown), forensic triage flag, notes (vendor and NVD links), and CWE codes when assigned. The catalog contains no personal data.

## Reading the data

- Inclusion means CISA has reliable evidence of active exploitation; it is a prioritization signal, not a severity score. Absence from the catalog does not mean a vulnerability is safe or unexploited.
- Due dates are remediation deadlines for U.S. federal civilian agencies under CISA Binding Operational Directive guidance; other organizations can treat them as a risk-based target, not a legal deadline.
- Known ransomware campaign use "Known" (${ransomwareKnown.length.toLocaleString('en-US')} entries) means CISA confirms use in a ransomware campaign; "Unknown" means CISA lacks that confirmation, not that ransomware use is ruled out.
- Forensic triage "Yes" (${forensicTriage.length.toLocaleString('en-US')} entries) flags entries where CISA guidance calls for forensic triage before or alongside remediation.
- Entries were added to the catalog from ${dates[0]} to ${dates[dates.length - 1]}. The catalog changes several times a week; check the catalog version above before treating this snapshot as current.

## Vendors with the most catalog entries

${top(new Map([...byVendor].map(([k, rows]) => [k, rows.length])), 10)
  .map(([vendor, n]) => `- ${vendor}: ${n.toLocaleString('en-US')} entries`)
  .join('\n')}

## Provenance and license

Source: official CISA KEV JSON feed (${manifest.sourceUrl}), a U.S. government work released under CC0 1.0, validated against the official schema at collection time. Snapshot JSON SHA-256: ${snapshotSha256}. This pack is Apache-2.0.
`
);

function entryBlock(v) {
  return [
    `### ${v.cveID} — ${v.vendorProject} ${v.product}: ${v.vulnerabilityName}`,
    '',
    `- Added to KEV catalog: ${v.dateAdded}; federal due date: ${v.dueDate}` +
      `; known ransomware campaign use: ${v.knownRansomwareCampaignUse}` +
      `; forensic triage: ${v.forensicTriage || 'not reported'}` +
      (v.cwes?.length ? `; CWE: ${v.cwes.join(', ')}` : ''),
    `- Description: ${v.shortDescription}`,
    `- Required action: ${v.requiredAction}`,
    `- Notes: ${v.notes}`,
  ].join('\n');
}

const ENTRIES_PER_FILE = 150;
function writeChunked(slugBase, title, intro, rows) {
  for (let start = 0; start < rows.length; start += ENTRIES_PER_FILE) {
    const part = rows.slice(start, start + ENTRIES_PER_FILE);
    const partNo = Math.floor(start / ENTRIES_PER_FILE) + 1;
    const slug = `${slugBase}${rows.length > ENTRIES_PER_FILE ? `-${partNo}` : ''}`;
    writeSkill(
      slug,
      `# ${title}${rows.length > ENTRIES_PER_FILE ? `, part ${partNo}` : ''}

${intro}

${part.map(entryBlock).join('\n\n')}
`
    );
  }
}

// Vendors with at least five entries get their own skill; the long tail is
// grouped alphabetically so no skill file is a single entry.
const otherVendors = [];
for (const [vendor, rows] of [...byVendor.entries()].sort((a, b) =>
  a[0].localeCompare(b[0])
)) {
  if (rows.length >= 5) {
    writeChunked(
      `vendor-${slugify(vendor)}`,
      `KEV entries — ${vendor}`,
      `CISA Known Exploited Vulnerabilities catalog ${manifest.catalogVersion} entries for ${vendor}, newest first. Cite the CVE ID and catalog version.`,
      rows
    );
  } else {
    otherVendors.push(...rows);
  }
}
writeChunked(
  'vendor-other',
  'KEV entries — other vendors',
  `CISA Known Exploited Vulnerabilities catalog ${manifest.catalogVersion} entries for vendors with fewer than five catalog entries, grouped by vendor, newest first within each vendor. Cite the CVE ID and catalog version.`,
  otherVendors
);

// Triage indexes: compact one-line lists an agent can scan before pulling
// the full entry from the vendor skill.
function indexLine(v) {
  return `- ${v.cveID} | ${v.vendorProject} ${v.product} | added ${v.dateAdded} | due ${v.dueDate} | ${v.vulnerabilityName}`;
}
const byAddedDesc = (rows) =>
  [...rows].sort(
    (a, b) =>
      b.dateAdded.localeCompare(a.dateAdded) || a.cveID.localeCompare(b.cveID)
  );
writeSkill(
  'index-ransomware-known',
  `# KEV index — known ransomware campaign use

${ransomwareKnown.length.toLocaleString('en-US')} CISA KEV catalog ${manifest.catalogVersion} entries with known ransomware campaign use, newest first. Full description and required action are in the vendor skills; cite the CVE ID.

${byAddedDesc(ransomwareKnown).map(indexLine).join('\n')}
`
);
writeSkill(
  'index-forensic-triage',
  `# KEV index — forensic triage required

${forensicTriage.length.toLocaleString('en-US')} CISA KEV catalog ${manifest.catalogVersion} entries flagged for forensic triage, newest first. Full description and required action are in the vendor skills; cite the CVE ID.

${byAddedDesc(forensicTriage).map(indexLine).join('\n')}
`
);

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: publisher, USERPROFILE: publisher },
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result.stdout;
}

const configPath = path.join(work, 'box.config.json');
run(boxBin, [
  'init',
  '--config',
  configPath,
  '--skills',
  skills,
  '--managed-skills',
  managed,
  '--agent',
  'publisher',
]);
run(boxBin, ['build', '--config', configPath]);
run(boxBin, ['status', '--config', configPath]);
run(cliBin, ['verify', path.join(publisher, '.knolo/box/skills.v5')]);
run(boxBin, [
  'export',
  '--config',
  configPath,
  '--out',
  exportDir,
  '--license',
  'Apache-2.0',
]);
copyFileSync(
  path.join(publisher, '.knolo/box/pins.json'),
  path.join(exportDir, 'pins.json')
);
copyFileSync(
  path.join(publisher, '.knolo/box/policy.json'),
  path.join(exportDir, 'policy.json')
);

const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const img of report.images ?? []) {
  if (img.path) img.path = `verification/${img.scope}.v5`;
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `\nExported: ${path.join(exportDir, 'skills.v5')} (${vulns.length} vulnerabilities, catalog ${manifest.catalogVersion}, snapshot sha256 ${snapshotSha256})`
);
