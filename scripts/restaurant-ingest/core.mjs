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

const COMPARED = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'servingGrams'];

/** Diff of fresh candidates against the reviewed rows for the same source. */
export function diffRows(reviewed, candidates) {
  const before = new Map(reviewed.map((row) => [row.id, row]));
  const after = new Map(candidates.map((row) => [row.id, row]));
  const added = candidates.filter((row) => !before.has(row.id));
  const removed = reviewed.filter((row) => !after.has(row.id));
  const changed = [];
  for (const row of candidates) {
    const old = before.get(row.id);
    if (!old) continue;
    const fields = COMPARED.filter((field) => (old[field] ?? null) !== (row[field] ?? null))
      .map((field) => ({ field, from: old[field] ?? null, to: row[field] ?? null }));
    if (fields.length) changed.push({ id: row.id, name: row.canonicalName, fields });
  }
  return { added, removed, changed, unchanged: candidates.length - added.length - changed.length };
}

export function diffMarkdown(source, diff, rejected, skippedCount) {
  const lines = [`### ${source.chain}`, '', `Source: ${source.url}`, ''];
  lines.push(`${diff.added.length} added, ${diff.changed.length} changed, ${diff.removed.length} removed, ${diff.unchanged} unchanged. ${rejected.length} rows failed the label check and ${skippedCount} lines didn't parse; none of those are used.`, '');
  if (diff.added.length) {
    lines.push('| Added | kcal | protein | carbs | fat | printed line |', '|---|---|---|---|---|---|');
    for (const row of diff.added) lines.push(`| ${row.canonicalName} | ${row.calories} | ${row.protein} | ${row.carbs} | ${row.fat} | \`${row.sourceLine}\` |`);
    lines.push('');
  }
  if (diff.changed.length) {
    lines.push('| Changed | field | was | now |', '|---|---|---|---|');
    for (const row of diff.changed) for (const field of row.fields) lines.push(`| ${row.name} | ${field.field} | ${field.from} | ${field.to} |`);
    lines.push('');
  }
  if (diff.removed.length) {
    lines.push('Removed (no longer in the document):', ...diff.removed.map((row) => `- ${row.canonicalName}`), '');
  }
  if (rejected.length) {
    lines.push('<details><summary>Failed the label check</summary>', '', ...rejected.map((row) => `- ${row.name}: ${row.reason} (\`${row.line}\`)`), '', '</details>', '');
  }
  return lines.join('\n');
}

/**
 * Puts reviewed rows into the verified catalog and their provenance into the sidecar file.
 * Replaces every earlier row from the same source. Pure: returns new objects.
 */
export function applyCandidates({ catalog, provenance }, source, accepted, meta) {
  const nextProvenance = { ...provenance };
  for (const row of catalog.foods) if (row.sourceId === source.id) delete nextProvenance[row.id];
  const rows = accepted.map(({ sourceUrl, retrievedAt, documentSha256, sourceLine, servingGrams, ...food }) => {
    nextProvenance[food.id] = { sourceUrl, retrievedAt, documentSha256, sourceLine, servingGrams };
    return { ...food, active: true };
  });
  const sourceRecord = {
    id: source.id,
    name: `${source.chain} official nutrition`,
    sourceType: 'OFFICIAL_RESTAURANT',
    brand: source.chain,
    citation: source.url,
    notes: `Ingested ${meta.retrievedAt} from the official document (sha256 ${meta.sha256.slice(0, 16)}); reviewed before merge.`,
  };
  return {
    catalog: {
      ...catalog,
      sources: [...catalog.sources.filter((entry) => entry.id !== source.id), sourceRecord],
      foods: [...catalog.foods.filter((row) => row.sourceId !== source.id), ...rows],
    },
    provenance: Object.fromEntries(Object.entries(nextProvenance).sort(([a], [b]) => a.localeCompare(b))),
  };
}
