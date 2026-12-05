import { checkEnergyDensity, checkLabelMath, validGtin } from './label.mjs';
import { containsPhrase, itemIdentity, normalizeIdentity, orderedSizes } from './identity.mjs';

const dayMs = 86_400_000;
const fdcDomain = 'fdc.nal.usda.gov';
export const ratchetCodes = new Set(['NO_RECEIPT', 'ALIAS_GENERIC', 'ALIAS_SHARED', 'UNVERIFIED_BADGE']);
const knownGenericAliases = new Set(['fries', 'chicken', 'cheese', 'lettuce', 'latte', 'slider', 'drink', 'nuggets', 'cookies', 'chips']);

function parseReceiptDate(value) {
  if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?Z)?$/.test(value ?? '')) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value.slice(0, 10) ? time : NaN;
}

export function hasReceipt(row, receipt, domains, restaurant, now) {
  const date = parseReceiptDate(row.retrievedAt);
  if (!receipt || receipt.rowId !== row.id || !Number.isFinite(date) || date > now
    || row.sourceUrl !== receipt.sourceUrl || row.retrievedAt !== receipt.retrievedAt
    || !/^[a-f0-9]{64}$/i.test(receipt.documentSha256 ?? '')
    || !receipt.printedLine?.trim() || !receipt.parser?.trim()
    || !Array.isArray(receipt.columns) || receipt.columns.length === 0) return false;
  try {
    const url = new URL(row.sourceUrl);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && (domains.includes(url.hostname) || (!restaurant && url.hostname === fdcDomain));
  } catch {
    return false;
  }
}

const nutrients = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const conflictingNutrients = (left, right) => nutrients.some((field) => left[field] !== right[field]);

function indexEntry(map, key, value) {
  const existing = map.get(key);
  if (existing) existing.push(value);
  else map.set(key, [value]);
}

export function auditCatalog(catalog, {
  provenance = {}, sourceRules = {}, signatures = [], sourceDrift = {}, estimateOnly = new Set(), now,
} = {}) {
  if (!Number.isFinite(now)) throw new Error('Pass the audit time explicitly.');
  const sources = new Map(catalog.sources.map((source) => [source.id, source]));
  const findings = [];
  const add = (rowId, code, detail, severity = 'fail') => findings.push({ rowId, code, severity, detail });
  const identities = new Map();
  const gtins = new Map();
  const aliases = new Map();
  const sizes = new Map();

  for (const row of catalog.foods.filter((food) => food.active !== false)) {
    const source = sources.get(row.sourceId);
    const rules = sourceRules[row.sourceId] ?? {};
    const brand = normalizeIdentity(row.brand ?? source?.brand);
    const restaurant = source?.sourceType === 'OFFICIAL_RESTAURANT';
    const receipt = provenance[row.id];
    const validReceipt = hasReceipt(row, receipt, rules.domains ?? [], restaurant, now);
    if (!validReceipt) {
      const canBeVerified = !estimateOnly.has(row.id);
      add(row.id, 'NO_RECEIPT', 'Evidence is absent, invalid, or outside the official source allowlist.', canBeVerified ? 'fail' : 'warn');
      if (canBeVerified && (restaurant || brand)) add(row.id, 'UNVERIFIED_BADGE', 'Current catalog source can produce a Verified label.');
    }

    const label = checkLabelMath(row);
    if (label) add(row.id, label.code, `Printed ${label.printed} kcal, expected ${Math.round(label.expected * 10) / 10} kcal.`,
      label.code === 'LABEL_MATH' ? 'fail' : 'warn');
    if (checkEnergyDensity(row)) add(row.id, 'ENERGY_DENSITY', 'Reported energy or macro weight exceeds the serving limit.');
    const age = (now - parseReceiptDate(row.retrievedAt)) / dayMs;
    if (age > 180) add(row.id, 'STALE', `Retrieved ${Math.floor(age)} days ago.`, age > 365 ? 'fail' : 'warn');
    if (row.barcode != null) {
      if (!validGtin(row.barcode)) add(row.id, 'GTIN_CHECK', 'Invalid GS1 length or check digit.');
      else indexEntry(gtins, row.barcode.padStart(14, '0'), row);
    }
    if (sourceDrift[row.id] && nutrients.some((field) => field in sourceDrift[row.id] && row[field] !== sourceDrift[row.id][field])) {
      add(row.id, 'SOURCE_DRIFT', 'The latest official parse differs from the catalog.');
    }

    const { item, family, rank } = itemIdentity(row, brand);
    const group = `${brand}:${item}`;
    indexEntry(identities, `${group}:${family}:${rank}`, row);
    if (family) indexEntry(sizes, `${group}:${family}`, { row, family, rank });

    for (const alias of new Set((row.aliases ?? []).map(normalizeIdentity))) {
      indexEntry(aliases, alias, { row, group });
      if (!restaurant && !brand) continue;
      const brandTokens = [brand, ...(rules.aliases ?? []).map(normalizeIdentity)];
      const scoped = brandTokens.some((token) => containsPhrase(alias, token))
        || signatures.some((entry) => normalizeIdentity(entry.chain) === brand && containsPhrase(alias, normalizeIdentity(entry.phrase)));
      if (!scoped || knownGenericAliases.has(alias)) add(row.id, 'ALIAS_GENERIC', alias);
    }
  }

  for (const group of [...identities.values(), ...gtins.values()]) {
    if (group.length < 2) continue;
    const code = group.some((row) => conflictingNutrients(group[0], row)) ? 'DUPLICATE_CONFLICT' : 'DUPLICATE';
    for (const row of group) add(row.id, code, group.map((entry) => entry.id).sort().join(', '));
  }
  for (const entries of sizes.values()) {
    entries.sort((left, right) => left.rank - right.rank);
    for (const [index, larger] of entries.entries()) {
      for (const smaller of entries.slice(0, index)) {
        if (smaller.rank >= larger.rank) continue;
        if (!orderedSizes(smaller.row.calories, larger.row.calories, larger.family, smaller.rank, larger.rank)) {
          add(larger.row.id, 'SIZE_ORDER', `${smaller.row.id} (${smaller.row.calories} kcal) vs ${larger.row.id} (${larger.row.calories} kcal).`);
        }
      }
    }
  }
  for (const [alias, entries] of aliases) {
    if (new Set(entries.map(({ group }) => group)).size < 2) continue;
    for (const { row } of entries) add(row.id, 'ALIAS_SHARED', alias);
  }

  return findings.sort((a, b) => a.code.localeCompare(b.code) || a.rowId.localeCompare(b.rowId) || a.detail.localeCompare(b.detail));
}

export function baselineFrom(findings) {
  const baseline = {};
  for (const { code, rowId, severity } of findings) {
    if (severity !== 'fail' || !ratchetCodes.has(code)) continue;
    baseline[code] ??= [];
    if (!baseline[code].includes(rowId)) baseline[code].push(rowId);
  }
  return baseline;
}

export function blockingFindings(findings, baseline, changedRowIds = new Set()) {
  return findings.filter(({ severity, code, rowId }) => severity === 'fail' && (
    changedRowIds.has(rowId) || !ratchetCodes.has(code) || !baseline[code]?.includes(rowId)
  ));
}