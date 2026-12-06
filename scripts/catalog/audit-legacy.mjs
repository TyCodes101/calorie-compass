import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCandidatePackages, readJson, root } from './audit.mjs';
import { normalizeIdentity } from '../../lib/nutrition/dataQuality/identity.mjs';

export const nutritionFields = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
export const fdcIndex = 'https://fdc.nal.usda.gov/download-datasets/';
const nutrition = (row) => Object.fromEntries(nutritionFields
  .filter((field) => Number.isFinite(row[field])).map((field) => [field, row[field]]));

function restaurantItemKey(name, sourceId) {
  let identity = normalizeIdentity(name);
  if (sourceId === 'in_n_out_official') {
    // The publisher uses "w/Onion" for the standard burger and describes the printed lettuce variant.
    identity = identity.replace(/\bw onion\b/g, '').replace(/\bbun replaced with lettuce$/, '').replace(/ +/g, ' ').trim();
  }
  return identity;
}

function paired(row, match, patch, evidence, reason) {
  const before = nutrition(row);
  const after = nutrition(match);
  const differences = Object.keys(patch).filter((field) => row[field] !== patch[field]);
  return {
    rowId: row.id, name: row.canonicalName, outcome: differences.length ? 'CORRECTED' : 'CONFIRMED',
    before, after, differences, reason, sourceUrl: evidence.sourceUrl, receipt: { ...evidence, rowId: row.id }, patch,
  };
}

function unverified(row, outcome, sourceUrl, reason, possibleIds) {
  return { rowId: row.id, name: row.canonicalName, outcome, before: nutrition(row), sourceUrl, reason,
    ...(possibleIds?.length ? { possibleIds } : {}) };
}

function findChainEvidence(row, registry, packages) {
  const source = registry.find((entry) => entry.id === row.sourceId);
  const url = source?.url ?? row.sourceUrl ?? null;
  const found = packages.flatMap((pack) => pack.candidates
    .filter((candidate) => candidate.sourceId === row.sourceId
      && restaurantItemKey(candidate.canonicalName, row.sourceId) === restaurantItemKey(row.canonicalName, row.sourceId))
    .map((candidate) => ({ candidate, provenance: pack.provenance[candidate.id] })));
  if (found.length !== 1 || !found[0].provenance) {
    const permitted = source?.automatedAccessAllowed === true;
    return unverified(row, permitted ? 'AMBIGUOUS' : 'NO_ACCESS', url,
      permitted ? 'No unique item and size pairing in the eligible parse.' : source?.termsNote ?? 'No reviewed source access.');
  }
  const { candidate, provenance } = found[0];
  const values = nutrition(candidate);
  if (nutritionFields.some((field) => !Number.isFinite(values[field]))) {
    return unverified(row, 'AMBIGUOUS', url, 'The candidate lacks a printed nutrient present in the catalog.');
  }
  const patch = { ...values, ...(candidate.servingGrams == null ? {} : { servingGrams: candidate.servingGrams }) };
  return {
    ...paired(row, candidate, patch, provenance, `Named menu pairing: ${candidate.canonicalName}`),
    candidateId: candidate.id,
  };
}

function findFdcEvidence(row, snapshot) {
  const matched = snapshot?.matches?.[row.id] ?? [];
  const completed = Object.keys(snapshot?.completed ?? {});
  const searched = row.brand ? completed.includes('branded_food_json')
    : ['foundation_food_json', 'sr_legacy_food_json', 'survey_food_json'].every((key) => completed.includes(key));
  const hasDocumentedServing = Boolean(row.servingGrams || row.servingUnit === 'g' || row.barcode);
  const publishedPortion = (match) => !row.brand && Number.isSafeInteger(match.receipt?.portionId)
    && Number.isFinite(match.receipt?.gramWeight) && match.receipt.gramWeight > 0
    && nutritionFields.every((field) => Number.isSafeInteger(match.receipt?.nutrientIds?.[field]));
  const qualified = matched.filter((match) => (hasDocumentedServing || publishedPortion(match))
    && match.portionMatches && match.values && Number.isSafeInteger(match.fdcId));
  const ids = matched.map(({ fdcId }) => fdcId).filter(Number.isSafeInteger);
  const url = ids.length === 1 ? `https://fdc.nal.usda.gov/food-details/${ids[0]}/nutrients` : fdcIndex;
  if (!searched) return unverified(row, 'NO_ACCESS', url, 'The required USDA publisher archives were unavailable or the audit was still pending.', ids);
  if (!matched.length) return unverified(row, 'NOT_FOUND', fdcIndex, 'No exact description and owner or GTIN pairing in the official snapshot.');
  if (!hasDocumentedServing && !matched.some(publishedPortion)) return unverified(row, 'AMBIGUOUS', url, 'The legacy row and publisher record did not establish the same serving.', ids);
  if (qualified.length !== 1 || matched.length !== 1) {
    return unverified(row, 'AMBIGUOUS', url, 'The candidates did not establish one exact product and serving with every required printed nutrient.', ids);
  }
  const selected = qualified[0];
  if (publishedPortion(selected)) {
    const reported = selected.values;
    const matchesRounding = Math.abs(reported.calories - row.calories) <= Math.max(10, row.calories * 0.05)
      && ['protein', 'carbs', 'fat'].every((field) => Math.abs(reported[field] - row[field]) <= 1);
    const patch = {
      ...(matchesRounding ? {} : reported),
      servingGrams: selected.receipt.gramWeight,
    };
    const evidence = paired(row, reported, patch, selected.receipt,
      `FDC ${selected.fdcId} · ${selected.description} · USDA portion ${selected.receipt.portionId}`);
    return matchesRounding ? { ...evidence, outcome: 'CONFIRMED', differences: [] } : evidence;
  }
  return paired(row, selected.values, selected.values, selected.receipt, `FDC ${selected.fdcId} · ${selected.description}${selected.brandOwner ? ` · ${selected.brandOwner}` : ''}`);
}

export function reviewLegacy(catalog, registry, packages, snapshot) {
  const sources = new Map(catalog.sources.map((source) => [source.id, source]));
  return catalog.foods.map((row) => sources.get(row.sourceId)?.sourceType === 'OFFICIAL_RESTAURANT'
    ? findChainEvidence(row, registry, packages)
    : findFdcEvidence(row, snapshot));
}

const escape = (value) => String(value ?? '—').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const values = (item) => item ? nutritionFields.map((field) => item[field] ?? '—').join(' / ') : '—';

export function historicalTable(sources, snapshot) {
  const completed = ['sr_legacy_food_json', 'survey_food_json'].every((key) => snapshot?.completed?.[key]);
  if (!completed || !Array.isArray(snapshot.historicalRestaurantMatches)) return null;
  const top = sources.filter((entry) => entry.inTop50).slice(0, 20)
    .filter((entry) => entry.status === 'NO_ACCESS' && entry.termsReviewed);
  const recorded = [...new Map(snapshot.historicalRestaurantMatches
    .filter((match) => Number.isSafeInteger(match.fdcId))
    .map((match) => [`${match.chain}:${match.fdcId}`, match])).values()];
  const rows = top.flatMap(({ chain }) => {
    const hits = recorded.filter((entry) => entry.chain === chain);
    return hits.length ? hits.map((match) =>
      `| ${escape(chain)} | [${match.fdcId}](https://fdc.nal.usda.gov/food-details/${match.fdcId}/nutrients) | ${escape(match.description)} | ${escape(match.publicationDate)} |`
    ) : [`| ${escape(chain)} | 0 | — | — |`];
  });
  return ['| Chain | FDC record or count | Historical description | Publication date |', '|---|---|---|---|', ...rows].join('\n');
}

function writeReview(entries, snapshot, catalogRef) {
  const statuses = ['CONFIRMED', 'CORRECTED', 'NOT_ON_MENU', 'NO_ACCESS', 'AMBIGUOUS', 'NOT_FOUND'];
  const counts = Object.fromEntries(statuses.map((status) => [status, entries.filter(({ outcome }) => status === outcome).length]));
  const output = { catalogRef, counts, usda: { completed: snapshot?.completed ?? {}, errors: snapshot?.errors ?? {} }, entries };
  writeFileSync(resolve(root, 'data/restaurant-catalog/legacy-fixes.json'), JSON.stringify(output, null, 2) + '\n');
  const report = [
    '# Legacy catalog receipts', '',
    `Reviewed ${entries.length} entries in \`${catalogRef}\` for an exact product and serving. The nutrient columns use kcal / protein g / carbohydrate g / fat g / fiber g / sugars g / sodium mg.`, '',
    Object.entries(counts).map(([status, count]) => `${status} ${count}`).join(' · '), '',
    ...(snapshot ? [
      'FoodData Central evidence came from its public archives. No API key, shared cache writes, or computed serving conversions were used.',
      ...Object.entries(output.usda.completed).map(([key, info]) => `- ${key}: ${info.recordsScanned.toLocaleString('en-US')} records scanned. [Publisher archive](${info.url})`),
      ...Object.entries(output.usda.errors).map(([key, reason]) => `- ${key}: ${reason}`),
    ] : ['The USDA archive workflow has not supplied evidence yet.']),
    '', '| Catalog row | Outcome | Catalog nutrients | Source nutrients | Matched line or FDC record | Source |',
    '|---|---|---|---|---|---|',
    ...entries.map((entry) => `| \`${entry.rowId}\` | ${entry.outcome} | ${values(entry.before)} | ${values(entry.after)} | ${escape(entry.receipt?.printedLine ?? entry.reason)}${entry.possibleIds ? ` (FDC ${entry.possibleIds.join(', ')})` : ''} | ${entry.sourceUrl ? `[Publisher](${entry.sourceUrl})` : '—'} |`),
  ];
  writeFileSync(resolve(root, 'docs/catalog-audit/legacy-rows.md'), report.join('\n') + '\n');
  console.log(JSON.stringify({ rows: entries.length, counts }, null, 2));
}

function main() {
  const args = process.argv.slice(2);
  const option = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const catalogRef = option('--catalog-ref') ?? '25e24f80937634de71d8e189c2bc620012241796';
  const snapshotPath = option('--fdc');
  const catalog = JSON.parse(execFileSync('git', ['show', `${catalogRef}:data/nutrition-catalog.json`], { cwd: root, encoding: 'utf8' }));
  const snapshot = snapshotPath ? JSON.parse(readFileSync(resolve(snapshotPath), 'utf8')) : null;
  const registry = readJson('data/restaurant-catalog/sources.json').sources;
  writeReview(reviewLegacy(catalog, registry, readCandidatePackages(), snapshot), snapshot, catalogRef);
  const historical = historicalTable(registry, snapshot);
  if (historical) {
    const file = resolve(root, 'docs/catalog-audit/chains.md');
    const text = readFileSync(file, 'utf8');
    const start = '<!-- historical-usda-start -->';
    const end = '<!-- historical-usda-end -->';
    if (text.includes(start) && text.includes(end)) {
      const head = text.slice(0, text.indexOf(start) + start.length);
      const tail = text.slice(text.indexOf(end));
      writeFileSync(file, head + '\n\n' + historical + '\n\n' + tail);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();