import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCatalog, baselineFrom, blockingFindings } from '../../lib/nutrition/dataQuality/checks.mjs';
import { brandLexicon } from '../../lib/nutrition/trust/brandLexicon.ts';
import { normalizeIdentity } from '../../lib/nutrition/dataQuality/identity.mjs';

export const root = fileURLToPath(new URL('../../', import.meta.url));
const catalogPath = 'data/nutrition-catalog.json';
const basePath = 'data/restaurant-catalog/legacy-baseline.json';

export function readJson(path, fallback) {
  const fullPath = resolve(root, path);
  if (fallback !== undefined && !existsSync(fullPath)) return fallback;
  return JSON.parse(readFileSync(fullPath, 'utf8'));
}

function readGitJson(ref, path, optional = false) {
  const read = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (optional && !read(['ls-tree', '-r', '--name-only', ref, '--', path]).trim()) return null;
  return JSON.parse(read(['show', `${ref}:${path}`]));
}

export function auditOptions(catalog, now = Date.now()) {
  const upstream = readJson('data/restaurant-ingest/sources.json').sources;
  const expansion = readJson('data/restaurant-catalog/sources.json', { sources: [] }).sources;
  const packaged = readJson('data/restaurant-catalog/official-domains.json', {});
  const sourceRules = Object.fromEntries(catalog.sources.map((source) => {
    const brand = normalizeIdentity(source.brand);
    const configured = [...upstream, ...expansion].filter((entry) =>
      entry.id === source.id || (brand && normalizeIdentity(entry.chain) === brand));
    return [source.id, {
      domains: [...(packaged[source.id] ?? []), ...configured.map((entry) => entry.domain).filter(Boolean)],
      aliases: [
        ...configured.flatMap((entry) => entry.aliases ?? []),
        ...brandLexicon.filter((entry) => normalizeIdentity(entry.canonical) === brand).flatMap((entry) => entry.aliases),
      ],
    }];
  }));
  const upstreamReceipts = readJson('data/restaurant-ingest/provenance.json', {});
  const provenance = Object.fromEntries(Object.entries(upstreamReceipts).map(([rowId, receipt]) => {
    const sourceId = catalog.foods.find((food) => food.id === rowId)?.sourceId;
    return [rowId, {
      ...receipt,
      rowId,
      printedLine: receipt.sourceLine,
      parser: 'pdftotext-layout',
      columns: upstream.find((source) => source.id === sourceId)?.columns,
    }];
  }));
  Object.assign(provenance, readJson('data/restaurant-catalog/provenance.json', {}));
  const corrections = readJson('data/restaurant-catalog/legacy-fixes.json', { entries: [] }).entries;
  const sourceDrift = Object.fromEntries(
    corrections.filter(({ outcome, receipt }) => outcome === 'CORRECTED' && receipt)
      .map(({ rowId, patch }) => [rowId, patch]),
  );
  Object.assign(sourceDrift, readJson('data/restaurant-catalog/source-drift.json', {}));
  return {
    now,
    sourceRules,
    provenance,
    signatures: readJson('data/restaurant-catalog/signature-items.json', []),
    estimateOnly: new Set(readJson('data/restaurant-catalog/estimate-only.json', [])),
    sourceDrift,
  };
}

export function readCandidatePackages() {
  const dir = resolve(root, 'data/restaurant-catalog/candidates');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
    .map((name) => readJson(`data/restaurant-catalog/candidates/${name}`));
}

export function auditCandidates() {
  const config = readJson('data/restaurant-catalog/sources.json').sources;
  const catalog = {
    sources: config.map((source) => ({ id: source.id, brand: source.chain, sourceType: 'OFFICIAL_RESTAURANT' })),
    foods: [],
  };
  const provenance = {};
  for (const pack of readCandidatePackages()) {
    catalog.foods.push(...pack.candidates);
    Object.assign(provenance, pack.provenance);
  }
  return blockingFindings(auditCatalog(catalog, { ...auditOptions(catalog), provenance }), {});
}
function changedRows(catalog, base) {
  const oldRows = new Map(base.foods.map((row) => [row.id, JSON.stringify(row)]));
  const oldSources = new Map(base.sources.map((source) => [source.id, JSON.stringify(source)]));
  const changedSources = new Set(catalog.sources.filter((source) =>
    JSON.stringify(source) !== oldSources.get(source.id)).map((source) => source.id));
  return new Set(catalog.foods.filter((row) =>
    JSON.stringify(row) !== oldRows.get(row.id) || changedSources.has(row.sourceId)).map((row) => row.id));
}

function counts(findings) {
  const byCode = Map.groupBy(findings, ({ code }) => code);
  return Object.fromEntries([...byCode].map(([code, entries]) => [code, new Set(entries.map(({ rowId }) => rowId)).size]));
}

function writeReport(catalog, findings, blockers) {
  const summary = counts(findings);
  const json = { rows: catalog.foods.length, findings, blockers, counts: summary };
  mkdirSync(resolve(root, 'docs/catalog-audit'), { recursive: true });
  writeFileSync(resolve(root, 'data/restaurant-catalog/audit.json'), JSON.stringify(json, null, 2) + '\n');
  const reportPath = resolve(root, 'docs/catalog-audit/report.md');
  const previous = existsSync(reportPath) ? readFileSync(reportPath, 'utf8') : '# Catalog audit\n';
  const marker = '<!-- generated quality findings -->';
  const section = [
    '## Data-quality findings', '', `Audited ${catalog.foods.length} catalog rows. ${blockers.length} blocking findings.`, '',
    '| Check | Rows |', '|---|---:|',
    ...Object.entries(summary).map(([code, count]) => `| \`${code}\` | ${count} |`),
  ].join('\n');
  writeFileSync(reportPath, `${previous.split(marker)[0].trimEnd()}\n\n${marker}\n\n${section}\n`);
}

function main() {
  const args = process.argv.slice(2);
  const option = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const ref = option('--catalog-ref');
  const against = option('--against');
  const catalog = ref ? readGitJson(ref, catalogPath) : readJson(catalogPath);
  const options = auditOptions(catalog);
  const findings = auditCatalog(catalog, options);
  if (args.includes('--init')) {
    if (!ref || existsSync(resolve(root, basePath))) throw new Error('Initialize once from a named catalog commit.');
    writeFileSync(resolve(root, basePath), JSON.stringify(baselineFrom(findings), null, 2) + '\n');
  }
  const baseline = readJson(basePath);
  const base = against ? readGitJson(against, catalogPath) : null;
  const blockers = blockingFindings(findings, baseline, base ? changedRows(catalog, base) : undefined);
  if (base) {
    const baseFoods = new Map(base.foods.map((row) => [row.id, row]));
    const servingAndNutrition = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'polyols', 'sugar', 'sodium',
      'servingGrams', 'servingQuantity', 'servingUnit', 'barcode'];
    for (const row of catalog.foods.filter(({ id, active }) => active !== false && options.estimateOnly.has(id))) {
      const previous = baseFoods.get(row.id);
      if (!previous || servingAndNutrition.some((field) => previous[field] !== row[field])) {
        blockers.push({ code: 'NO_RECEIPT', rowId: row.id, detail: 'An estimate-only exception cannot add or replace catalog nutrition.' });
      }
    }
  }
  blockers.push(...auditCandidates());
  const prior = against ? readGitJson(against, basePath, true) : null;
  if (prior) {
    for (const [code, rowIds] of Object.entries(baseline)) {
      for (const rowId of rowIds) {
        if (!prior[code]?.includes(rowId)) blockers.push({ code, rowId, detail: 'Legacy baseline grew.' });
      }
    }
  }
  if (args.includes('--write')) writeReport(catalog, findings, blockers);
  console.log(JSON.stringify({ rows: catalog.foods.length, counts: counts(findings), blockers }, null, 2));
  if (blockers.length) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();