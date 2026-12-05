// Pure helpers for the official-restaurant nutrition ingester. No network or file access here,
// so every rule (robots, row parsing, plausibility, diff) is unit tested.

/** True when robots.txt lets `userAgent` fetch `path`. Longest matching rule wins; Allow wins ties. */
export function robotsAllows(robotsText, userAgent, path) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const rawLine of String(robotsText ?? '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const index = line.indexOf(':');
    if (index < 0) continue;
    const field = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (field === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === 'allow' || field === 'disallow') current.rules.push({ allow: field === 'allow', path: value });
  }

  const token = String(userAgent).split('/')[0].toLowerCase();
  const specific = groups.filter((group) => group.agents.some((agent) => agent !== '*' && token.includes(agent)));
  const applicable = specific.length ? specific : groups.filter((group) => group.agents.includes('*'));
  const rules = applicable.flatMap((group) => group.rules).filter((rule) => rule.path !== '' || rule.allow);

  let best = null;
  for (const rule of rules) {
    if (!robotsPathMatches(rule.path, path)) continue;
    const length = rule.path.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) best = { allow: rule.allow, length };
  }
  return best ? best.allow : true;
}

function robotsPathMatches(pattern, path) {
  if (pattern === '') return true;
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
}

export function sourceMayBeFetched(source) {
  if (!source.termsReviewed) return { ok: false, reason: 'terms not reviewed' };
  if (!source.automatedAccessAllowed) return { ok: false, reason: 'terms forbid automated access' };
  let url;
  try {
    url = new URL(source.url);
  } catch {
    return { ok: false, reason: 'bad url' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'not https' };
  if (url.hostname !== source.domain) return { ok: false, reason: `host ${url.hostname} is not the allowlisted ${source.domain}` };
  return { ok: true, reason: null };
}

const NUMBER = /^(?:<\s*)?\d+(?:\.\d+)?$/;

/**
 * Turns `pdftotext -layout` lines into rows. A row is an item name followed by exactly
 * `columns.length` numbers. Anything else (headers, footnotes, wrapped names, rows with a
 * missing or extra value) is reported as skipped, with the reason, and never guessed.
 */
export function parseNutritionTable(text, columns, options = {}) {
  const rows = [];
  const skipped = [];
  // Some tables list variants under their base item ("with mustard & ketchup instead of spread"
  // under "Hamburger w/Onion"). Those rows get the last base item's name in front.
  const variantPattern = options.variantRows ? new RegExp(options.variantRows, 'i') : null;
  let baseName = null;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/ /g, ' ').trimEnd();
    if (!line.trim()) continue;
    const cells = line.trim().split(/\s{2,}/);
    const numbers = [];
    while (cells.length && NUMBER.test(cells[cells.length - 1].replace(/,/g, ''))) {
      numbers.unshift(cells.pop());
    }
    // Single spaces between numbers ("250 13 5") land in one cell; split those too.
    while (cells.length) {
      const tail = cells[cells.length - 1].split(/\s+/);
      const trailing = [];
      while (tail.length && NUMBER.test(tail[tail.length - 1].replace(/,/g, ''))) trailing.unshift(tail.pop());
      if (!trailing.length) break;
      numbers.unshift(...trailing);
      cells[cells.length - 1] = tail.join(' ');
      if (!cells[cells.length - 1]) cells.pop();
    }
    let name = cells.join(' ').replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();
    if (!numbers.length) continue;
    if (variantPattern && variantPattern.test(name)) {
      if (!baseName) {
        skipped.push({ line: line.trim(), reason: 'variant row with no base item above it' });
        continue;
      }
      name = `${baseName} ${name}`;
    } else if (name && numbers.length === columns.length) {
      baseName = name;
    }
    if (!name || !/[a-z]/i.test(name)) {
      skipped.push({ line: line.trim(), reason: 'no item name' });
      continue;
    }
    if (numbers.length !== columns.length) {
      skipped.push({ line: line.trim(), reason: `expected ${columns.length} numbers, found ${numbers.length}` });
      continue;
    }
    const values = {};
    columns.forEach((column, index) => {
      if (column) values[column] = Number(numbers[index].replace(/[<,\s]/g, ''));
    });
    rows.push({ name, values, line: line.trim() });
  }
  return { rows, skipped };
}

/**
 * The label check every row must pass: calories agree with 4/4/9 from the printed macros
 * (within 20 kcal or 20%, since labels round each value), and nothing is negative or absurd.
 */
export function checkRow(values) {
  const { calories, protein, carbs, fat } = values;
  for (const key of ['calories', 'protein', 'carbs', 'fat']) {
    if (typeof values[key] !== 'number' || !Number.isFinite(values[key])) return { ok: false, reason: `missing ${key}` };
    if (values[key] < 0) return { ok: false, reason: `negative ${key}` };
  }
  if (calories > 4000) return { ok: false, reason: 'calories over 4,000' };
  const atwater = protein * 4 + carbs * 4 + fat * 9;
  const tolerance = Math.max(20, calories * 0.2);
  if (Math.abs(atwater - calories) > tolerance) {
    return { ok: false, reason: `calories ${calories} vs ${Math.round(atwater)} from macros` };
  }
  return { ok: true, reason: null };
}

function slug(text) {
  return String(text).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

/** Builds catalog-shaped candidate rows. Each one cites its document, its hash and the exact line. */
export function buildCandidates(source, parsed, meta) {
  const accepted = [];
  const rejected = [];
  const seen = new Set();
  for (const row of parsed.rows) {
    const check = checkRow(row.values);
    if (!check.ok) {
      rejected.push({ name: row.name, line: row.line, reason: check.reason });
      continue;
    }
    const id = `${source.id.replace(/_official$/, '')}_${slug(row.name)}`;
    if (seen.has(id)) {
      rejected.push({ name: row.name, line: row.line, reason: 'duplicate item name in the document' });
      continue;
    }
    seen.add(id);
    const v = row.values;
    accepted.push({
      id,
      canonicalName: `${source.chain} ${row.name}`,
      brand: source.chain,
      servingQuantity: 1,
      servingUnit: 'serving',
      servingGrams: v.servingGrams ?? null,
      calories: v.calories,
      protein: v.protein,
      carbs: v.carbs,
      fat: v.fat,
      fiber: v.fiber ?? 0,
      sugar: v.sugar ?? 0,
      sodium: v.sodium ?? 0,
      sourceId: source.id,
      sourceUrl: source.url,
      retrievedAt: meta.retrievedAt,
      documentSha256: meta.sha256,
      sourceLine: row.line,
      // Only "<chain> <item>" style aliases: a sourced chain row must never answer a generic query.
      aliases: [...new Set((source.aliases ?? [source.chain]).map((alias) => `${alias} ${row.name}`.toLowerCase()))],
    });
  }
  return { accepted, rejected };
}

const COMPARED = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const CORE = ['calories', 'protein', 'carbs', 'fat'];

/**
 * Diff of fresh candidates against the catalog rows already credited to the same source.
 * A catalog row entered by hand under another id counts as `confirmed` when its calories and
 * macros equal the document's, which is how the tool double-checks hand-entered rows.
 */
export function diffRows(reviewed, candidates) {
  const byId = new Map(reviewed.map((row) => [row.id, row]));
  const matched = new Set();
  const added = [];
  const changed = [];
  const confirmed = [];
  for (const row of candidates) {
    const old = byId.get(row.id)
      ?? reviewed.find((entry) => !matched.has(entry.id) && CORE.every((field) => entry[field] === row[field]));
    if (!old) {
      added.push(row);
      continue;
    }
    matched.add(old.id);
    const fields = COMPARED.filter((field) => old[field] !== undefined && old[field] !== row[field])
      .map((field) => ({ field, from: old[field], to: row[field] }));
    if (fields.length) changed.push({ id: old.id, name: old.canonicalName ?? row.canonicalName, fields });
    else confirmed.push({ id: old.id, name: old.canonicalName ?? row.canonicalName, documentName: row.canonicalName });
  }
  const notInDocument = reviewed.filter((row) => !matched.has(row.id));
  return { added, changed, confirmed, notInDocument };
}

/**
 * The catalog matcher accepts a row when the query is contained in one of its aliases, so a chain
 * row whose item name is a plain food ("French Fries") would answer a generic "french fries".
 * Such rows are flagged and apply.mjs leaves them out until matching requires the chain name.
 */
export function genericNameRisk(row, source) {
  const normalize = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const chainWords = new Set((source.aliases ?? [source.chain]).flatMap((alias) => normalize(alias).split(' ')));
  const bare = normalize(row.canonicalName.slice(source.chain.length))
    .split(' ')
    .filter((word) => !chainWords.has(word))
    .join(' ');
  // Any plain food word in the item name is enough: "hamburger" is contained in "hamburger w onion".
  const words = new Set(bare.split(' ').filter(Boolean));
  return GENERIC_FOOD_WORDS.some((word) => words.has(word));
}

const GENERIC_FOOD_WORDS = ['burger', 'hamburger', 'cheeseburger', 'fries', 'fry', 'shake', 'milk', 'coffee', 'cocoa', 'soda', 'lemonade', 'nuggets', 'sandwich', 'salad', 'taco', 'burrito', 'pizza', 'wings', 'chicken', 'rice', 'cookie', 'tea', 'water', 'juice'];

export function diffMarkdown(source, diff, rejected, skippedCount) {
  const lines = [`### ${source.chain}`, '', `Source: ${source.url}`, ''];
  lines.push(`${diff.confirmed.length} catalog rows confirmed by the document, ${diff.changed.length} differ, ${diff.added.length} new, ${diff.notInDocument.length} catalog rows not found in it. ${rejected.length} rows failed the label check and ${skippedCount} lines didn't parse; none of those are used.`, '');
  if (diff.changed.length) {
    lines.push('**Catalog differs from the official document:**', '', '| Row | field | catalog | document |', '|---|---|---|---|');
    for (const row of diff.changed) for (const field of row.fields) lines.push(`| ${row.name} | ${field.field} | ${field.from} | ${field.to} |`);
    lines.push('');
  }
  if (diff.confirmed.length) {
    lines.push('Confirmed:', ...diff.confirmed.map((row) => `- ${row.name} (document: ${row.documentName})`), '');
  }
  if (diff.added.length) {
    lines.push('| New | kcal | protein | carbs | fat | generic-name risk | printed line |', '|---|---|---|---|---|---|---|');
    for (const row of diff.added) lines.push(`| ${row.canonicalName} | ${row.calories} | ${row.protein} | ${row.carbs} | ${row.fat} | ${genericNameRisk(row, source) ? 'yes, held back' : 'no'} | \`${row.sourceLine.replace(/\s{2,}/g, ' ')}\` |`);
    lines.push('');
  }
  if (diff.notInDocument.length) {
    lines.push('Catalog rows for this source that the document does not list:', ...diff.notInDocument.map((row) => `- ${row.canonicalName}`), '');
  }
  if (rejected.length) {
    lines.push('<details><summary>Failed the label check</summary>', '', ...rejected.map((row) => `- ${row.name}: ${row.reason}`), '', '</details>', '');
  }
  return lines.join('\n');
}

/**
 * Adds reviewed new rows to the verified catalog and their provenance to the sidecar file.
 * Rows already in the catalog are never rewritten here: a difference is shown in the diff and a
 * person fixes it. Rows with a generic-name risk are held back. Pure: returns new objects.
 */
export function applyCandidates({ catalog, provenance }, source, accepted, meta) {
  const existing = catalog.foods.filter((row) => row.sourceId === source.id);
  const diff = diffRows(existing, accepted);
  const nextProvenance = { ...provenance };
  const rows = [];
  const heldBack = [];
  for (const candidate of diff.added) {
    if (genericNameRisk(candidate, source) || catalog.foods.some((row) => row.id === candidate.id)) {
      heldBack.push(candidate.canonicalName);
      continue;
    }
    const { sourceUrl, retrievedAt, documentSha256, sourceLine, servingGrams, ...food } = candidate;
    nextProvenance[food.id] = { sourceUrl, retrievedAt, documentSha256, sourceLine, servingGrams };
    rows.push({ ...food, active: true });
  }
  const sources = catalog.sources.some((entry) => entry.id === source.id)
    ? catalog.sources
    : [...catalog.sources, {
        id: source.id,
        name: `${source.chain} official nutrition`,
        sourceType: 'OFFICIAL_RESTAURANT',
        brand: source.chain,
        citation: source.url,
        notes: `Ingested ${meta.retrievedAt} from the official document (sha256 ${meta.sha256.slice(0, 16)}); reviewed before merge.`,
      }];
  return {
    catalog: { ...catalog, sources, foods: [...catalog.foods, ...rows] },
    provenance: Object.fromEntries(Object.entries(nextProvenance).sort(([a], [b]) => a.localeCompare(b))),
    added: rows.map((row) => row.canonicalName),
    heldBack,
  };
}
