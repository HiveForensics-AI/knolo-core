// Rebuild the Offense->Defense->Control Closure Graph Pack from the pinned
// snapshot in data/defense-closure-snapshot.json and export the V5 image
// into verification/.
// Usage: node examples/defense-closure-graph-pack/build.mjs
//
// The snapshot is the only input. No network access and no model calls: it
// distills CTID KEV->ATT&CK and NIST SP 800-53->ATT&CK mappings, MITRE
// D3FEND countermeasure inference, the NIST OSCAL catalog, MITRE ATLAS,
// and the sibling ICS candidate-technique slice, collected and pinned by
// tools/build_snapshot.py (see data/manifest.json and NOTICE.md).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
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
const snapshotPath = path.join(here, 'data/defense-closure-snapshot.json');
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
const snapshot = JSON.parse(snapshotBytes.toString('utf8'));
const {
  techniques,
  countermeasures,
  controls,
  kevCveTechniques,
  atlas,
  gaps,
  stats,
} = snapshot;
if (
  Object.keys(techniques).length !== manifest.stats.techniques ||
  Object.keys(countermeasures).length !== manifest.stats.countermeasures ||
  Object.keys(controls).length !== manifest.stats.nistControlsMapped
) {
  throw new Error(
    'Snapshot counts disagree with the manifest. Refusing to build.'
  );
}

const work = mkdtempSync(path.join(os.tmpdir(), 'knolo-defense-closure-pack-'));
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
const fmt = (n) => n.toLocaleString('en-US');
const capped = (list, cap) =>
  list.length <= cap
    ? list.join(', ')
    : `${list.slice(0, cap).join(', ')} (+${list.length - cap} more)`;

const topControls = Object.entries(controls)
  .sort((a, b) => b[1].kevCvesCovered - a[1].kevCvesCovered)
  .slice(0, 10);

writeSkill(
  'overview',
  `# Offense to defense to control closure graph — overview

This pack closes the loop the sibling packs open. It joins ${fmt(stats.kevMappings)} official CTID mappings from ${fmt(stats.kevCvesMapped)} known-exploited CVEs (CISA KEV) to MITRE ATT&CK exploitation techniques, ${fmt(stats.nistMappings)} CTID mappings from ${fmt(stats.nistControlsMapped)} NIST SP 800-53 Rev.5 controls to ATT&CK, and ${fmt(stats.d3fendEdges)} MITRE D3FEND countermeasure links (${fmt(stats.countermeasures)} countermeasures) inferred through shared digital artifacts, over ${fmt(stats.techniques)} techniques in total. It also carries the MITRE ATLAS AI-threat module (${fmt(stats.atlas.techniques)} techniques/sub-techniques, ${fmt(stats.atlas.mitigations)} mitigations, ${fmt(stats.atlas['case-studies'])} case studies) and marks the ${fmt(stats.icsCandidateTechniques)} techniques that are candidates from the sibling CISA ICS pack. Snapshot taken ${snapshot.snapshotDate}. Search by technique ID (T1190), CVE ID, D3FEND ID (D3-...), or NIST control ID (SI-04); cite the IDs and the snapshot date.

## How to read the closure

- CVE -> technique: official CTID exploitation-technique mapping for KEV CVEs (asserted by CTID with references), distinct from the sibling ICS pack's candidate chain, which is labeled candidate wherever it appears.
- Technique -> countermeasure: D3FEND inference through shared digital artifacts, exactly as D3FEND defines it. Inferred, not hand-asserted; a countermeasure acting on the same artifact is a candidate defense to evaluate, not a guarantee.
- Technique -> control: official CTID NIST SP 800-53 Rev.5 mapping (protects/detects/responds semantics in the source; mapping types preserved per technique).
- Gaps are computed, not asserted: ${fmt(gaps.kevTechniquesWithoutCountermeasure.length)} KEV-mapped techniques have no D3FEND countermeasure in this snapshot and ${fmt(gaps.kevTechniquesWithoutControl.length)} have no mapped NIST control; ${fmt(gaps.nonMappableTechniques.length)} techniques are recorded non-mappable by CTID. See the gap index skill.

## Controls covering the most known-exploited CVEs (via mapped techniques)

${topControls.map(([id, c]) => `- ${id} ${c.name}: ${fmt(c.kevCvesCovered)} KEV CVEs via ${fmt(c.techniques.length)} techniques`).join('\n')}

Coverage here means a mapped technique is used to exploit that CVE; it does not prove the control, as implemented anywhere, stops the exploitation. This is a pinned snapshot; refresh with tools/build_snapshot.py. Snapshot JSON SHA-256: ${snapshotSha256}. Code and original compilation are Apache-2.0; framework data remains under its owners' terms — see NOTICE.md. CIS Controls are deliberately excluded (CC BY-NC-ND 4.0).
`
);

function techniqueBlock([id, t]) {
  const lines = [
    `### ${id} — ${t.name}`,
    '',
    `- Closure: ${fmt(t.closure.kevCves)} known-exploited CVEs, ${fmt(t.closure.countermeasures)} D3FEND countermeasures (inferred via shared artifacts), ${fmt(t.closure.controls)} NIST SP 800-53 controls` +
      (t.icsCandidate
        ? '; ICS candidate technique in the sibling CISA ICS pack'
        : '') +
      (t.mappingTypes.length
        ? `; control mapping types: ${t.mappingTypes.join(', ')}`
        : ''),
  ];
  if (t.kevCves.length)
    lines.push(`- Known-exploited CVEs: ${capped(t.kevCves, 25)}`);
  if (t.d3fend.length) {
    lines.push(
      `- Countermeasures: ${t.d3fend.map((d) => `${d} ${countermeasures[d]?.name ?? ''} (${countermeasures[d]?.tactic ?? ''})`).join('; ')}`
    );
  } else {
    lines.push('- Countermeasures: none inferred in this snapshot (gap).');
  }
  if (t.nistControls.length) {
    lines.push(
      `- NIST controls: ${t.nistControls.map((c) => `${c} ${controls[c]?.name ?? ''}`).join('; ')}`
    );
  } else {
    lines.push('- NIST controls: none mapped in this snapshot (gap).');
  }
  return lines.join('\n');
}

const ROWS_PER_FILE = 60;
function writeChunked(slugBase, title, intro, rows, render) {
  for (let start = 0; start < rows.length; start += ROWS_PER_FILE) {
    const part = rows.slice(start, start + ROWS_PER_FILE);
    const partNo = Math.floor(start / ROWS_PER_FILE) + 1;
    const slug = `${slugBase}${rows.length > ROWS_PER_FILE ? `-${partNo}` : ''}`;
    writeSkill(
      slug,
      `# ${title}${rows.length > ROWS_PER_FILE ? `, part ${partNo}` : ''}\n\n${intro}\n\n${part.map(render).join('\n\n')}\n`
    );
  }
}

const techniqueRows = Object.entries(techniques).sort(
  (a, b) =>
    b[1].kevCves.length - a[1].kevCves.length || a[0].localeCompare(b[0])
);
writeChunked(
  'techniques',
  'ATT&CK techniques with defense/control closure',
  'Every technique in the closure graph, most known-exploited CVEs first, with its D3FEND countermeasures (inferred) and NIST SP 800-53 controls (official CTID mapping). Cite technique, countermeasure, and control IDs.',
  techniqueRows,
  techniqueBlock
);

writeChunked(
  'countermeasures',
  'D3FEND countermeasures',
  `${fmt(Object.keys(countermeasures).length)} MITRE D3FEND countermeasures reached from this graph, with the techniques each one counters (inferred via shared digital artifacts).`,
  Object.entries(countermeasures).sort((a, b) => a[0].localeCompare(b[0])),
  ([id, c]) =>
    `- ${id} — ${c.name} (tactic: ${c.tactic}); counters ${fmt(c.techniques.length)} techniques: ${capped(c.techniques, 30)}`
);

writeChunked(
  'controls',
  'NIST SP 800-53 Rev.5 controls mapped to ATT&CK',
  `${fmt(Object.keys(controls).length)} controls with official CTID mappings, ranked by known-exploited CVEs covered via mapped techniques. Coverage is not proof of effectiveness as implemented.`,
  Object.entries(controls).sort(
    (a, b) => b[1].kevCvesCovered - a[1].kevCvesCovered
  ),
  ([id, c]) =>
    `- ${id} — ${c.name} (family: ${c.family}); ${fmt(c.kevCvesCovered)} KEV CVEs via ${fmt(c.techniques.length)} techniques: ${capped(c.techniques, 30)}`
);

writeChunked(
  'kev-cve-techniques',
  'Known-exploited CVEs and their exploitation techniques',
  `${fmt(Object.keys(kevCveTechniques).length)} CISA KEV CVEs with official CTID exploitation-technique mappings; follow the technique ID into the techniques skills for countermeasures and controls.`,
  Object.entries(kevCveTechniques).sort((a, b) => a[0].localeCompare(b[0])),
  ([cve, tids]) =>
    `- ${cve}: ${tids.map((t) => `${t} ${techniques[t]?.name ?? ''}`).join('; ')}`
);

writeSkill(
  'index-gaps',
  `# Defense/control gaps (computed)

Computed from the pinned snapshot, not asserted by any source:

- KEV-mapped techniques with no D3FEND countermeasure inferred: ${gaps.kevTechniquesWithoutCountermeasure.join(', ') || 'none'}
- KEV-mapped techniques with no NIST control mapped: ${gaps.kevTechniquesWithoutControl.join(', ') || 'none'}
- All techniques with no countermeasure: ${fmt(gaps.techniquesWithoutCountermeasure.length)} of ${fmt(stats.techniques)}
- All techniques with no control: ${fmt(gaps.techniquesWithoutControl.length)} of ${fmt(stats.techniques)}
- Techniques CTID records as non-mappable to NIST controls: ${fmt(gaps.nonMappableTechniques.length)}

A gap here means no mapping/inference exists in these pinned sources; it does not prove no defense exists.
`
);

const atlasRows = [
  ...Object.entries(atlas.tactics ?? {}).map(
    ([id, name]) => `- ${id} tactic — ${name}`
  ),
  ...Object.entries(atlas.techniques ?? {}).map(
    ([id, name]) => `- ${id} technique — ${name}`
  ),
  ...Object.entries(atlas.mitigations ?? {}).map(
    ([id, name]) => `- ${id} mitigation — ${name}`
  ),
  ...Object.entries(atlas['case-studies'] ?? {}).map(
    ([id, name]) => `- ${id} case study — ${name}`
  ),
];
writeChunked(
  'atlas-ai-threats',
  'MITRE ATLAS AI-threat module',
  `MITRE ATLAS 2026.12: ${fmt(stats.atlas.tactics)} tactics, ${fmt(stats.atlas.techniques)} techniques/sub-techniques, ${fmt(stats.atlas.mitigations)} mitigations, ${fmt(stats.atlas['case-studies'])} case studies. IDs and names only; see NOTICE.md for terms.`,
  atlasRows,
  (line) => line
);

// Optional GPU entity-resolution vendor registry (build-time embeddings
// only; the pack ships the linkage table as text, no vector store).
const linkagePath = path.join(here, 'data/entity-linkage.json');
if (existsSync(linkagePath)) {
  const linkageBytes = readFileSync(linkagePath);
  const linkageSha256 = createHash('sha256').update(linkageBytes).digest('hex');
  if (
    manifest.entityLinkage &&
    manifest.entityLinkage.sha256 !== linkageSha256
  ) {
    throw new Error(
      'Entity linkage hash mismatch vs manifest. Refusing to build.'
    );
  }
  const linkage = JSON.parse(linkageBytes.toString('utf8'));
  const rows = [
    `Method: ${linkage.method}. Model: ${linkage.model} (${linkage.dimensions} dimensions, device ${linkage.device}). ${fmt(linkage.entities)} distinct normalized vendor entities, ${fmt(linkage.candidatePairs)} exhaustive candidate pairs scored. Thresholds: auto-link >= ${linkage.thresholds.auto}, review band ${linkage.thresholds.review}-${linkage.thresholds.auto}. Validation: ${linkage.validation} Linkage table SHA-256: ${linkageSha256}.`,
    '',
    '## Auto-links (same vendor family, manually audited)',
    ...linkage.autoLinks.map((l) => `- ${l.a} = ${l.b} (cosine ${l.score})`),
    '',
    '## Review band (candidates only, known false pairs exist — never identity)',
    ...linkage.reviewBand.map((l) => `- ${l.a} ~ ${l.b} (cosine ${l.score})`),
    '',
    '## Raw spelling variants collapsed by normalization',
    ...Object.entries(linkage.variants).map(
      ([k, v]) => `- ${k}: ${v.join(' | ')}`
    ),
  ];
  writeChunked(
    'vendor-registry',
    'Canonical vendor registry (GPU entity resolution)',
    'Vendor-name canonicalization for the sibling CISA ICS pack, computed with build-time embeddings on a GPU lab and shipped as text. Auto-links are audited same-family; review band is candidates only. Product-string identity linkage was audited and rejected: high-similarity product pairs are neighbouring versions/models, not the same entity.',
    rows,
    (line) => line
  );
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
  `\nExported: ${path.join(exportDir, 'skills.v5')} (${stats.techniques} techniques, ${stats.countermeasures} countermeasures, snapshot sha256 ${snapshotSha256})`
);
