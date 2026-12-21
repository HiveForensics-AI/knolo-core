// Rebuild the SEC Form D Offerings Pack from the pinned corporate-only snapshot
// in data/form-d-snapshot.csv and export the V5 image into verification/.
// Usage: node examples/sec-form-d-offerings-pack/build.mjs
//
// The snapshot is the only input. No network access, no model calls, and no
// personal data: the CSV carries issuer-level fields only (accession, CIK,
// issuer name, form, filed date, business state, incorporation state, SIC,
// industry group, offering amounts, EDGAR link). Related-person names, phone
// numbers, and street addresses from the source filings are excluded by
// construction and re-checked in verify.mjs.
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
const snapshotPath = path.join(here, 'data/form-d-snapshot.csv');
const manifestPath = path.join(here, 'data/manifest.json');
const exportDir = path.join(here, 'verification');

const STATE_NAMES = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
  PR: 'Puerto Rico',
  VI: 'U.S. Virgin Islands',
  GU: 'Guam',
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) =>
    Object.fromEntries(header.map((h, i) => [h, r[i] ?? '']))
  );
}

function money(value) {
  if (!value) return 'not reported';
  if (/^indefinite$/i.test(value)) return 'Indefinite';
  const n = Number(value);
  return Number.isFinite(n) ? `$${n.toLocaleString('en-US')}` : value;
}

const snapshotBytes = readFileSync(snapshotPath);
const snapshotSha256 = createHash('sha256').update(snapshotBytes).digest('hex');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.snapshotSha256 !== snapshotSha256) {
  throw new Error(
    `Snapshot hash mismatch: manifest ${manifest.snapshotSha256}, actual ${snapshotSha256}. ` +
      'Refusing to build from an unpinned snapshot.'
  );
}
const filings = parseCsv(snapshotBytes.toString('utf8'));
if (filings.length !== manifest.rowCount) {
  throw new Error(
    `Row count mismatch: manifest ${manifest.rowCount}, actual ${filings.length}.`
  );
}

// Deterministic order independent of snapshot row order.
filings.sort(
  (a, b) =>
    a.business_state.localeCompare(b.business_state) ||
    b.filed_date.localeCompare(a.filed_date) ||
    a.accession.localeCompare(b.accession)
);

const work = mkdtempSync(path.join(os.tmpdir(), 'knolo-sec-form-d-pack-'));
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

const byState = new Map();
const byIndustry = new Map();
let indefinite = 0;
for (const f of filings) {
  const state = f.business_state || 'UNKNOWN';
  if (!byState.has(state)) byState.set(state, []);
  byState.get(state).push(f);
  if (f.industry_group)
    byIndustry.set(
      f.industry_group,
      (byIndustry.get(f.industry_group) ?? 0) + 1
    );
  if (/^indefinite$/i.test(f.total_offering_amount)) indefinite += 1;
}
const dates = filings.map((f) => f.filed_date).sort();
const top = (map, n) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n);

writeSkill(
  'overview',
  `# SEC Form D private offerings snapshot — overview

This pack indexes ${filings.length.toLocaleString('en-US')} SEC Form D and Form D/A filings (private securities offerings) filed ${dates[0]} to ${dates[dates.length - 1]}, snapshot taken ${manifest.snapshotDate}. One line per filing, grouped by issuer business state. Search by issuer name, state, industry group, or accession number; cite the accession number and EDGAR link from the matching line.

## Fields (corporate only)

Each filing line carries accession number, CIK, issuer (company/fund) name, form type, filed date, business state, incorporation state, SIC code when reported, industry group, total offering amount, total amount sold, and the EDGAR filing link. Related-person names, executive names, phone numbers, and street addresses that appear in the source filings are deliberately excluded.

## Reading the data

- Form D is a new offering notice; Form D/A amends an earlier filing, so the same offering can appear more than once.
- Total offering amount is the size the issuer reported, not money necessarily raised; total amount sold is the portion reported sold at filing time. ${indefinite.toLocaleString('en-US')} filings report an Indefinite offering amount (common for open-ended funds).
- Amounts are as filed and are not audited. This pack is a finding aid over public filings, not investment advice and not proof that an offering is legitimate.

## Busiest states in this snapshot

${top(new Map([...byState].map(([k, v]) => [k, v.length])), 10)
  .map(
    ([s, n]) =>
      `- ${STATE_NAMES[s] ?? s} (${s}): ${n.toLocaleString('en-US')} filings`
  )
  .join('\n')}

## Largest industry groups in this snapshot

${top(byIndustry, 10)
  .map(([g, n]) => `- ${g}: ${n.toLocaleString('en-US')} filings`)
  .join('\n')}

## Provenance and license

Base compilation: wjewell3/recent-sec-form-d-offerings (CC0 1.0), itself derived from SEC EDGAR public-domain data. Offering amounts and industry group were extracted from each filing's EDGAR primary document using a corporate-field whitelist. Snapshot CSV SHA-256: ${snapshotSha256}. This pack is Apache-2.0.
`
);

const LINES_PER_FILE = 600;
for (const [state, rows] of [...byState.entries()].sort((a, b) =>
  a[0].localeCompare(b[0])
)) {
  const stateName =
    state === 'UNKNOWN' ? 'State not reported' : (STATE_NAMES[state] ?? state);
  for (let start = 0; start < rows.length; start += LINES_PER_FILE) {
    const part = rows.slice(start, start + LINES_PER_FILE);
    const partNo = Math.floor(start / LINES_PER_FILE) + 1;
    const slug = `state-${state.toLowerCase()}${rows.length > LINES_PER_FILE ? `-${partNo}` : ''}`;
    const lines = part.map(
      (f) =>
        `- ${f.filed_date} | ${f.issuer_name} | CIK ${f.cik} | Form ${f.form} | ${stateName} (${state})` +
        ` | incorporated ${f.incorporation_state || 'not reported'}` +
        (f.sic_code ? ` | SIC ${f.sic_code}` : '') +
        ` | industry: ${f.industry_group || 'not reported'}` +
        ` | offering: ${money(f.total_offering_amount)} | sold: ${money(f.total_amount_sold)}` +
        ` | accession ${f.accession} | ${f.edgar_url}`
    );
    writeSkill(
      slug,
      `# Form D filings — ${stateName} (${state})${rows.length > LINES_PER_FILE ? `, part ${partNo}` : ''}

SEC Form D / D/A private offering filings by issuers with business state ${stateName} (${state}), filed ${dates[0]} to ${dates[dates.length - 1]}, newest first. Corporate fields only; cite accession number and EDGAR link.

${lines.join('\n')}
`
    );
  }
}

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
  `\nExported: ${path.join(exportDir, 'skills.v5')} (${filings.length} filings, snapshot sha256 ${snapshotSha256})`
);
