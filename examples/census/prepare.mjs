import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const skills = process.argv[2];
if (!skills) throw new Error('Usage: node prepare.mjs EMPTY_SKILLS_DIRECTORY');
const geography = JSON.parse(readFileSync(new URL('./geography.json', import.meta.url), 'utf8'));

function add(id, text) {
  const dir = join(skills, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), text + '\n', { flag: 'wx' });
}

for (const [year, { areas, source }] of Object.entries(geography)) {
  for (const [code, name] of Object.entries(areas)) {
    add(`ct${code}`, [
      `ct${code} | ${name} | GEOID ${code} | Connecticut, January 1, ${year}.`,
      'This code occurs in this snapshot only. Keep the leading zero.',
      `Source: U.S. Census Bureau, TIGERweb, ${source}`,
    ].join('\n'));
  }
}

add('ct-join', [
  'Why does a Connecticut county join lose every row?',
  'The 2020 Census and 2024 ACS county GEOID sets have zero overlap.',
  'Eight former counties and nine planning regions use different boundaries.',
  'Keep vintage with each key. Never pair by position or assume a one-to-one conversion.',
  'For comparable statistics, use the same vintage or obtain an appropriate geographic crosswalk.',
  'Source: U.S. Census Bureau, https://www2.census.gov/geo/pdfs/reference/ct_county_equiv_change.pdf',
].join('\n'));
