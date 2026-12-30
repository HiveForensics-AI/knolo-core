// Rebuild the GLEIF LEI Ownership Pack from the pinned snapshot in data/
// and export the V5 image into verification/.
// Usage: node examples/gleif-lei-ownership-pack/build.mjs
//
// Inputs are only the pinned snapshot files (entities.jsonl.gz,
// edges.jsonl.gz, collisions.json) verified against data/manifest.json.
// No network access and no model calls. Source data: GLEIF Golden Copy
// (CC0 1.0), Level 1 entity reference data + Level 2 relationship data,
// collected by tools/build_snapshot.py.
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
import { gunzipSync } from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const exportDir = path.join(here, 'verification');
const manifest = JSON.parse(
  readFileSync(path.join(here, 'data/manifest.json'), 'utf8')
);

function loadPinned(file, expectedSha256, expectedCount) {
  const gz = readFileSync(path.join(here, 'data', file));
  const sha256 = createHash('sha256').update(gz).digest('hex');
  if (sha256 !== expectedSha256) {
    throw new Error(
      `${file} hash mismatch: manifest ${expectedSha256}, actual ${sha256}. ` +
        'Refusing to build from an unpinned snapshot.'
    );
  }
  const rows = gunzipSync(gz)
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  if (rows.length !== expectedCount) {
    throw new Error(
      `${file} row count mismatch: manifest ${expectedCount}, actual ${rows.length}.`
    );
  }
  return rows;
}

const entities = loadPinned(
  'entities.jsonl.gz',
  manifest.entitiesGzSha256,
  manifest.entityCount
);
const edges = loadPinned(
  'edges.jsonl.gz',
  manifest.edgesGzSha256,
  manifest.edgeCount
);
const collisions = JSON.parse(
  readFileSync(path.join(here, 'data/collisions.json'), 'utf8')
);

// Whitelist gate: snapshot rows carry only the fields recorded in the
// manifest; sole proprietors (natural persons) must never appear.
const entityFields = new Set(manifest.entityFields);
const byLei = new Map();
for (const e of entities) {
  for (const key of Object.keys(e)) {
    if (!entityFields.has(key)) {
      throw new Error(`entity ${e.lei} carries non-whitelisted field ${key}`);
    }
  }
  if (e.cat === 'SOLE_PROPRIETOR') {
    throw new Error(`sole proprietor ${e.lei} must not be in the snapshot`);
  }
  if (!/^[0-9A-Z]{20}$/.test(e.lei)) {
    throw new Error(`malformed LEI ${e.lei}`);
  }
  if (byLei.has(e.lei)) throw new Error(`duplicate LEI ${e.lei}`);
  byLei.set(e.lei, e);
}
const parentsOf = new Map();
const childrenOf = new Map();
for (const edge of edges) {
  if (!byLei.has(edge.c) || !byLei.has(edge.p)) {
    throw new Error(`edge endpoint outside entity set: ${edge.c} -> ${edge.p}`);
  }
  if (!parentsOf.has(edge.c)) parentsOf.set(edge.c, []);
  parentsOf.get(edge.c).push(edge);
  if (!childrenOf.has(edge.p)) childrenOf.set(edge.p, []);
  childrenOf.get(edge.p).push(edge);
}

// Entities left with no relationship after cleaning dropped every edge
// touching an excluded or missing endpoint. Declared in the manifest;
// the build refuses drift so the overview wording stays honest.
const isolatedCount = entities.filter(
  (e) => !parentsOf.has(e.lei) && !childrenOf.has(e.lei)
).length;
if (manifest.isolatedEntities !== isolatedCount) {
  throw new Error(
    `isolated entity count mismatch: manifest ${manifest.isolatedEntities}, actual ${isolatedCount}.`
  );
}

const TYPE_CODE = {
  IS_DIRECTLY_CONSOLIDATED_BY: 'DP',
  IS_ULTIMATELY_CONSOLIDATED_BY: 'UP',
  'IS_FUND-MANAGED_BY': 'FM',
  IS_SUBFUND_OF: 'SF',
  IS_FEEDER_TO: 'FT',
  IS_INTERNATIONAL_BRANCH_OF: 'BR',
};
const VALID_CODE = {
  FULLY_CORROBORATED: 'val:FULL',
  PARTIALLY_CORROBORATED: 'val:PARTIAL',
  ENTITY_SUPPLIED_ONLY: 'val:SUPPLIED-ONLY',
};
const clean = (s) =>
  String(s ?? '')
    .replace(/[|\n\r]+/g, '/')
    .trim();

function entityLine(e) {
  const parts = [e.lei, clean(e.name), `jur:${e.juris || 'unknown'}`];
  if (e.cat !== 'GENERAL') parts.push(`cat:${e.cat}`);
  if (!(e.estatus === 'ACTIVE' && e.rstatus === 'ISSUED')) {
    parts.push(`${e.estatus}/${e.rstatus}`);
  }
  parts.push(`${clean(e.hq_city)}, ${e.hq_cc}`);
  if (e.valid && e.valid !== 'FULLY_CORROBORATED' && VALID_CODE[e.valid]) {
    parts.push(VALID_CODE[e.valid]);
  }
  const parents = (parentsOf.get(e.lei) ?? [])
    .slice()
    .sort((a, b) => a.t.localeCompare(b.t) || a.p.localeCompare(b.p))
    .map((edge) => `${TYPE_CODE[edge.t] ?? edge.t}:${edge.p}`);
  if (parents.length) parts.push(`par ${parents.join(' ')}`);
  if (e.successor) parts.push(`succ:${e.successor}`);
  return `- ${parts.join(' | ')}`;
}

const work = mkdtempSync(path.join(os.tmpdir(), 'knolo-gleif-lei-pack-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
const skills = path.join(work, 'skills');
const managed = path.join(work, 'managed-skills');
const publisher = path.join(work, 'publisher');
mkdirSync(managed, { recursive: true });
mkdirSync(publisher, { recursive: true });
mkdirSync(exportDir, { recursive: true });

let skillCount = 0;
function writeSkill(slug, body) {
  const bytes = Buffer.byteLength(body, 'utf8');
  if (bytes > 250 * 1024) {
    throw new Error(`skill ${slug} is ${bytes} bytes, over the box file cap`);
  }
  const dir = path.join(skills, slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'SKILL.md'), body);
  skillCount += 1;
}

const MAX_SKILL_BYTES = 190 * 1024;
function writeChunked(slugBase, title, intro, lines) {
  let part = [];
  let partBytes = 0;
  let partNo = 0;
  const flush = () => {
    if (!part.length) return;
    partNo += 1;
    writeSkill(
      `${slugBase}-${partNo}`,
      `# ${title}, part ${partNo}\n\n${intro}\n\n${part.join('\n')}\n`
    );
    part = [];
    partBytes = 0;
  };
  for (const line of lines) {
    const lineBytes = Buffer.byteLength(line, 'utf8') + 1;
    if (partBytes + lineBytes > MAX_SKILL_BYTES && part.length) flush();
    part.push(line);
    partBytes += lineBytes;
  }
  flush();
  return partNo;
}

const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unknown';
const fmt = (n) => n.toLocaleString('en-US');
const countBy = (rows, key) => {
  const map = new Map();
  for (const row of rows) map.set(row[key], (map.get(row[key]) ?? 0) + 1);
  return [...map.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  );
};

writeSkill(
  'overview',
  `# GLEIF LEI ownership graph — overview

This pack indexes the complete GLEIF Level 2 ownership graph from the Golden Copy published ${manifest.publishDate} UTC: ${fmt(entities.length)} legal entities and ${fmt(edges.length)} relationship records (${fmt(entities.length + edges.length)} records total), enriched with Level 1 entity reference data. All but ${fmt(isolatedCount)} of these entities participate in at least one reported relationship: direct or ultimate accounting consolidation parent, fund manager, sub-fund, feeder fund, or international branch. The ${fmt(isolatedCount)} isolated entities remain in the snapshot because cleaning dropped every relationship touching them (excluded or missing endpoint); they are counted as isolatedEntities in data/manifest.json rather than silently dropped. Search by LEI, legal name, jurisdiction, or parent LEI; cite the LEI and the Golden Copy publish date.

## Why this pack exists

An auditor check on 2026-12-29 found no GLEIF or LEI pack in examples/ and no open pull request covering it, while vulnerability packs were already crowded. Entity identity and ownership are the first question in investigations, fraud and chargeback review, and air-gapped deployments cannot call the GLEIF API. This pack makes that lookup local, pinned, and receipt-verifiable offline.

## Fields

Entity lines are compact: LEI (ISO 17442), legal name, jur: legal jurisdiction, cat: entity category when not GENERAL, entity/registration status when not ACTIVE/ISSUED, headquarters city and country, val: validation level when not fully corroborated (PARTIAL or SUPPLIED-ONLY), par: parent LEIs by relationship code (DP direct consolidation parent, UP ultimate consolidation parent, FM fund manager, SF sub-fund of, FT feeder to, BR international branch of), and succ: successor LEI when reported. The full relationship list, legal form, registration authority, and creation year are in the pinned snapshot; child counts are not stored in the snapshot — the top-parents index lists counts for the 500 parents with the most reported children, and any other child count is derivable by counting relationship records for that parent LEI in data/edges.jsonl.gz; parent LEIs embedded in each entity line make the graph searchable in both directions by LEI. The pinned snapshot in data/ additionally carries registration authority entity id, legal-address city and country when different from headquarters, initial registration and next renewal dates, managing LOU, and conformity flag.

## Reading the data

- A parent link is as reported to the LEI system and validated to the level shown (absence of a val: token means fully corroborated); it is evidence to check, not proof of beneficial ownership. Level 2 covers accounting consolidation and fund relationships, not every shareholder.
- Registration LAPSED (${fmt(entities.filter((e) => e.rstatus === 'LAPSED').length)} entities) means the LEI record was not renewed on schedule; the entity may still exist. RETIRED, ANNULLED, and DUPLICATE records are kept because investigators meet them in old documents.
- val:SUPPLIED-ONLY (${fmt(entities.filter((e) => e.valid === 'ENTITY_SUPPLIED_ONLY').length)} entities) means the data was not corroborated against a registration authority; treat name and jurisdiction as asserted.
- Absence from this pack means only that the entity reported no Level 2 relationship in this Golden Copy; most LEI holders are not in the graph. Sole proprietors (natural persons) were excluded by design.
- Name-collision indexes list different LEIs with identical or near-identical normalized legal names. A collision is a triage signal for impersonation or duplicate registration checks; it never asserts two LEIs are the same entity.

## Coverage

Categories: ${countBy(entities, 'cat')
    .map(([k, n]) => `${k} ${fmt(n)}`)
    .join('; ')}. Relationships: ${countBy(edges, 't')
    .map(([k, n]) => `${k} ${fmt(n)}`)
    .join(
      '; '
    )}. Jurisdictions represented: ${new Set(entities.map((e) => e.juris)).size}. Largest jurisdictions: ${countBy(
    entities,
    'juris'
  )
    .slice(0, 10)
    .map(([k, n]) => `${k} ${fmt(n)}`)
    .join('; ')}.

## Provenance and license

Source: GLEIF Golden Copy files ${manifest.lei2File} (LEI-CDF ${manifest.lei2CdfVersion}, ${fmt(manifest.lei2RecordCount)} records) and ${manifest.rrFile} (RR-CDF ${manifest.rrCdfVersion}, ${fmt(manifest.rrRecordCount)} records), published ${manifest.publishDate} UTC under CC0 1.0. Snapshot SHA-256 pins are in data/manifest.json. This pack is Apache-2.0. GLEIF does not endorse this pack.
`
);

// Entity skills grouped by jurisdiction, sorted by legal name.
const byJurisdiction = new Map();
for (const e of entities) {
  const key = e.juris || 'unknown';
  if (!byJurisdiction.has(key)) byJurisdiction.set(key, []);
  byJurisdiction.get(key).push(e);
}
for (const [jurisdiction, rows] of [...byJurisdiction.entries()].sort((a, b) =>
  a[0].localeCompare(b[0])
)) {
  rows.sort(
    (a, b) =>
      clean(a.name).localeCompare(clean(b.name)) || a.lei.localeCompare(b.lei)
  );
  writeChunked(
    `entities-${slugify(jurisdiction)}`,
    `LEI entities — jurisdiction ${jurisdiction}`,
    `${fmt(rows.length)} legal entities in the GLEIF Level 2 ownership graph with legal jurisdiction ${jurisdiction}, Golden Copy ${manifest.publishDate} UTC, sorted by legal name. Cite the LEI.`,
    rows.map(entityLine)
  );
}

// Forensic triage indexes.
const topParents = [...childrenOf.entries()]
  .map(([lei, rows]) => ({
    lei,
    count: rows.length,
    name: byLei.get(lei)?.name ?? '',
  }))
  .sort((a, b) => b.count - a.count || a.lei.localeCompare(b.lei))
  .slice(0, 500);
writeChunked(
  'index-top-parents',
  'LEI index — parents with the most reported children',
  `The 500 parent LEIs with the most reported child relationships in the Golden Copy ${manifest.publishDate} UTC. Child entities carry this LEI in their par: field; the full edge list is in data/edges.jsonl.gz.`,
  topParents.map((p) => `- ${p.lei} | ${clean(p.name)} | kids:${p.count}`)
);
writeSkill(
  'index-name-collisions',
  `# LEI index — legal-name collisions (entity-resolution audit)

Different LEIs can carry identical or near-identical legal names. This index summarizes a CPU sparse entity-resolution audit over all ${fmt(collisions.entities)} graph entities (method: ${collisions.method}). A collision is a triage signal for impersonation, shell-company, or duplicate-registration checks; it never asserts two LEIs are the same entity, and no records were merged.

- Exact normalized-name collision groups: ${fmt(collisions.exact_collision_groups)} groups covering ${fmt(collisions.entities_in_exact_collisions)} entities.
- Exact collision groups spanning more than one jurisdiction: ${fmt(collisions.cross_jurisdiction_exact_groups)}.
- Near-duplicate name pairs at TF-IDF cosine 0.90 or higher within the same jurisdiction, excluding exact duplicates: ${fmt(collisions['near_duplicate_pairs_ge_0.90_within_jurisdiction'])} pairs.

## Largest exact collision groups

${collisions.top_exact_groups
  .map(
    (g) =>
      `- ${g.normalized_name} | count:${g.count} | jurisdictions:${g.jurisdictions.join(',')} | LEIs: ${g.leis.join(', ')}`
  )
  .join('\n')}

## Highest-scoring near-duplicate pairs (sample)

${collisions.near_duplicate_examples
  .slice(0, 50)
  .map(
    (p) =>
      `- score:${p.score} | jurisdiction:${p.juris} | ${p.a} ${clean(p.name_a)} | ${p.b} ${clean(p.name_b)}`
  )
  .join('\n')}
`
);

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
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
  `\nExported: ${path.join(exportDir, 'skills.v5')} (${entities.length} entities, ${edges.length} relationships, ${skillCount} skills, Golden Copy ${manifest.publishDate})`
);
