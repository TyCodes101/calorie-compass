/**
 * Builds tests/fixtures/corpus/collisions.json: every pair of brands that share a word, both
 * directions, plus the generic-word collisions found by the sweeps. Run with `npx tsx scripts/build-collision-corpus.ts`.
 */
import { writeFileSync } from 'node:fs';

import { brandLexicon, normalizeBrandText } from '../lib/nutrition/trust/brandLexicon';

type Case = { id: string; query: string; record: { name: string; brand: string | null }; expect: 'drop' | 'keep' | 'flag'; source: string };

const words = (text: string) => normalizeBrandText(text).trim().split(' ').filter((word) => word.length > 2 && !['the', 'and'].includes(word));
const cases: Case[] = [];
const entries = brandLexicon.filter((entry) => entry.matchCanonical !== false || entry.aliases.length);
for (const a of entries) {
  for (const b of entries) {
    if (a === b) continue;
    const shared = words(`${a.canonical} ${a.aliases.join(' ')}`).filter((word) => words(`${b.canonical} ${b.aliases.join(' ')}`).includes(word));
    if (!shared.length) continue;
    const query = a.aliases[0] ?? a.canonical;
    cases.push({ id: `pair-${cases.length + 1}`, query, record: { name: `${b.canonical} Original`, brand: b.canonical }, expect: 'drop', source: `shares "${shared[0]}"` });
  }
}

const sweep: Array<[string, string, string | null, Case['expect']]> = [
  ['mike and ikes', "Jersey Mike's Turkey Sub Regular", "Jersey Mike's", 'drop'],
  ['cracker jack', 'Goldfish Crackers', 'Goldfish', 'drop'],
  ['cracker barrel pancakes', 'Goldfish Crackers', 'Goldfish', 'drop'],
  ['papa murphys pizza', 'Pepperoni Pizza', "Papa John's", 'drop'],
  ['owyn protein shake', 'Core Power 26g Protein Shake', 'Fairlife', 'drop'],
  ['orgain protein shake', 'Core Power 26g Protein Shake', 'Fairlife', 'drop'],
  ['in n out double double', 'Double Cheeseburger', "McDonald's", 'drop'],
  ['ghost energy drink', 'Celsius Energy Drink', 'Celsius', 'drop'],
  ['c4 energy drink', 'Celsius Energy Drink', 'Celsius', 'drop'],
  ['peter pan peanut butter', 'Creamy Peanut Butter', 'Jif', 'drop'],
  ['kirkland protein bar', 'Barebells Protein Bar', 'Barebells', 'drop'],
  ['clif builders bar', 'Clif Bar Chocolate Chip', 'Clif Bar', 'drop'],
  ['tacobell crunchwrap', "McDonald's Big Mac", "McDonald's", 'drop'],
  ['kind bar', 'Nutrition bar or meal replacement bar, NFS', null, 'flag'],
  ['white claw', 'Bread, white', null, 'drop'],
  ['jelly belly', 'Jelly sandwich, NFS', null, 'flag'],
  ['mikes hard lemonade', 'Alcoholic beverage, malt beer, hard lemonade', null, 'flag'],
  ['corona beer', 'Beer', null, 'flag'],
  ['mike and ikes', 'Mike and Ike Original Fruits Chewy Candy', 'Mike and Ike', 'keep'],
  ['michelob ultra', 'Michelob ULTRA Superior Light Beer', null, 'keep'],
  ["reese's pieces", "Reese's Pieces", null, 'keep'],
  ['chikfila nugs', 'Chick-fil-A Nuggets 8 count', 'Chick-fil-A', 'keep'],
];
for (const [query, name, brand, expectation] of sweep) {
  cases.push({ id: `sweep-${cases.length + 1}`, query, record: { name, brand }, expect: expectation, source: 'adversarial sweep 2026-12-05' });
}

writeFileSync('tests/fixtures/corpus/collisions.json', `${JSON.stringify(cases, null, 1)}\n`);
console.log(`${cases.length} collision cases`);
