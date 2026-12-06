import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildCandidates, diffMarkdown, diffRows, genericNameRisk, parseNutritionTable, robotsAllows, sourceMayBeFetched } from './core.mjs';
import { parseHtmlTable, parseJsonRecords, parseSizedPdf } from './adapters/tables.mjs';
import { checkEnergyDensity, checkLabelMath } from '../../lib/nutrition/dataQuality/label.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const load = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const upstream = load('data/restaurant-ingest/sources.json');
const expansion = load('data/restaurant-catalog/sources.json');
const maximumBytes = 24 * 1024 * 1024;
const requiredFields = ['calories', 'protein', 'carbs', 'fat'];

function parse(text, source) {
  if (source.format === 'html') return parseHtmlTable(text, source);
  if (source.format === 'json') return parseJsonRecords(text, source);
  if (source.layout === 'sized') return parseSizedPdf(text, source);
  return parseNutritionTable(text, source.columns, { variantRows: source.variantRows });
}

export function coreOutput(text, source, meta) {
  const parsed = parse(text, source);
  return { ...buildCandidates(source, parsed, meta), skipped: parsed.skipped };
}

export function sourceConfiguration(source) {
  if (!Array.isArray(source.columns) || !requiredFields.every((field) => source.columns.includes(field))) return false;
  const columns = source.columns.filter(Boolean);
  if (new Set(columns).size !== columns.length) return false;
  if (source.format === 'html') return typeof source.tableSelector === 'string' && source.tableSelector.length > 0;
  if (source.format === 'json') {
    return typeof source.nameField === 'string' && Array.isArray(source.numberFields) && source.numberFields.length === source.columns.length;
  }
  return source.format === 'pdf';
}

const combo = /\b(?:combos?|meal deals?|complete meals?|kids? meals?|boxed meals?|caniac|the box|the 3 finger)\b/i;
const volume = /\b\d+(?:\.\d+)?\s*(?:fl\.?\s*)?oz\.?\b/i;

export function compileCandidates(text, source, meta) {
  if (!sourceConfiguration(source)) throw new Error('Parser does not have a reviewed column configuration.');
  const parsed = parse(text, source);
  const raw = { ...buildCandidates(source, parsed, meta), skipped: parsed.skipped };
  const rejected = [...raw.rejected];
  const eligibleNames = new Map(parsed.rows.map((row) => [JSON.stringify([row.name, row.line]), row]));
  const provenance = {};
  const candidates = [];
  for (const row of raw.accepted) {
    const parsedName = row.canonicalName.slice(source.chain.length + 1);
    const printed = eligibleNames.get(JSON.stringify([parsedName, row.sourceLine]));
    const { documentSha256, sourceLine, ...food } = row;
    for (const field of ['fiber', 'sugar', 'sodium', 'polyols']) {
      if (printed.values[field] === undefined) delete food[field];
      else food[field] = printed.values[field];
    }
    const math = checkLabelMath(food);
    const reason = combo.test(printed.name) ? 'combo or meal'
      : volume.test(printed.name) && !food.servingGrams ? 'volume-only serving'
      : /[<>]\s*\d/.test(sourceLine) ? 'qualified numeric value'
      : math?.code === 'LABEL_MATH' ? 'LABEL_MATH'
      : checkEnergyDensity(food) ? 'ENERGY_DENSITY' : null;
    if (reason) {
      rejected.push({ name: row.canonicalName, reason });
      continue;
    }
    provenance[food.id] = {
      rowId: food.id,
      sourceUrl: food.sourceUrl,
      retrievedAt: food.retrievedAt,
      documentSha256,
      printedLine: sourceLine,
      parser: source.layout === 'sized' ? 'pdftotext-sized' : source.format === 'pdf' ? 'pdftotext-layout' : source.format,
      columns: source.columns,
    };
    candidates.push({
      ...food,
      aliases: [...new Set([food.canonicalName.toLowerCase(), ...food.aliases])],
      ...(genericNameRisk(row, source) ? { heldBack: 'generic_name' } : {}),
    });
  }
  return { candidates, provenance, rejected: rejected.map(({ name, reason }) => ({ name, reason })), skippedCount: raw.skipped.length };
}

function createFetcher() {
  let lastRequest = 0;
  return async function politeFetch(url) {
    const delay = Math.max(upstream.delayMs, 5000);
    await sleep(Math.max(0, lastRequest + delay - Date.now()));
    lastRequest = Date.now();
    return fetch(url, {
      headers: { 'User-Agent': upstream.userAgent }, redirect: 'manual',
      signal: AbortSignal.timeout(45_000),
    });
  };
}

async function readLimited(response) {
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body ?? []) {
    length += chunk.length;
    if (length > maximumBytes) throw new Error('Response exceeds document size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function fetchSource(source, politeFetch) {
  const allowed = sourceMayBeFetched(source);
  if (!allowed.ok) return { status: 'NO_ACCESS', reason: allowed.reason };
  if (!sourceConfiguration(source)) return { status: source.status ?? 'PARSE_FAILED', reason: 'Parser layout is awaiting review.' };

  const url = new URL(source.url);
  const robots = await politeFetch(`${url.origin}/robots.txt`);
  if (!robots.ok && robots.status !== 404) {
    return { status: 'BLOCKED', reason: `robots.txt HTTP ${robots.status}` };
  }
  if (robots.ok && !robotsAllows((await readLimited(robots)).toString('utf8'), upstream.userAgent, url.pathname + url.search)) {
    return { status: 'NO_ACCESS', reason: 'robots.txt disallows the document.' };
  }
  const response = await politeFetch(url.href);
  if (!response.ok) return { status: 'BLOCKED', reason: `document HTTP ${response.status}` };
  const bytes = await readLimited(response);
  const challenge = /(?:captcha|just a moment|access denied|verify (?:you are|that you are) human)/i;
  if (source.format === 'pdf' && !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return { status: 'BLOCKED', reason: 'The endpoint did not return a PDF.' };
  }
  if (source.format !== 'pdf' && challenge.test(bytes.subarray(0, 4096).toString('utf8'))) {
    return { status: 'BLOCKED', reason: 'The response appears to be a bot challenge.' };
  }
  const text = source.format === 'pdf'
    ? execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes, encoding: 'utf8', maxBuffer: maximumBytes })
    : bytes.toString('utf8');
  return { text, meta: { retrievedAt: new Date().toISOString().slice(0, 10), sha256: createHash('sha256').update(bytes).digest('hex') } };
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const up = [...upstream.sources];
  const own = [...expansion.sources];
  const ref = option('--catalog-ref');
  const catalog = ref
    ? JSON.parse(execFileSync('git', ['show', `${ref}:data/nutrition-catalog.json`], { cwd: root, encoding: 'utf8' }))
    : load('data/nutrition-catalog.json');
  const only = option('--only')?.split(',').filter(Boolean);
  const sources = only ? only.map((id) => [...own, ...up].find((source) => source.id === id)) : own.filter((source) => source.ingest);
  if (sources.some((source) => !source || !/^[a-z0-9_]+$/.test(source.id))) throw new Error('Unknown or invalid source ID.');
  const out = resolve(option('--out') ?? resolve(root, 'tmp/chain-catalog'));
  const summary = ['## Chain catalog ingest', ''];
  const outcomes = [];
  const fetchPolite = createFetcher();
  mkdirSync(resolve(out, 'candidates'), { recursive: true });
  for (const source of sources) {
    try {
      const fetched = await fetchSource(source, fetchPolite);
      if (!fetched.text) {
        outcomes.push({ chain: source.chain, id: source.id, status: fetched.status ?? 'PARSE_FAILED', reason: fetched.reason });
        continue;
      }
      const result = compileCandidates(fetched.text, source, fetched.meta);
      const prior = catalog.foods.filter((food) => food.sourceId === source.id);
      const withPrintedLine = result.candidates.map((row) => ({ ...row, sourceLine: result.provenance[row.id].printedLine }));
      summary.push(diffMarkdown(source, diffRows(prior, withPrintedLine), result.rejected, result.skippedCount));
      writeFileSync(resolve(out, 'candidates', `${source.id}.json`), JSON.stringify(result, null, 2) + '\n');
      outcomes.push({
        chain: source.chain, id: source.id, status: result.candidates.length ? 'INGESTED' : 'PARSE_FAILED', robots: 'allowed',
        retrievedAt: fetched.meta.retrievedAt, rows: result.candidates.length,
        heldBack: result.candidates.filter((row) => row.heldBack).length, skipped: result.skippedCount, rejected: result.rejected.length,
      });
    } catch (error) {
      outcomes.push({ chain: source.chain, id: source.id, status: 'PARSE_FAILED', reason: error.message });
    }
  }
  summary.push('| Chain | Status | Detail |', '|---|---|---|', ...outcomes.map((outcome) =>
    `| ${outcome.chain} | ${outcome.status} | ${outcome.reason ?? `${outcome.rows} candidate rows`} |`));
  const report = summary.join('\n') + '\n';
  writeFileSync(resolve(out, 'outcomes.json'), JSON.stringify(outcomes, null, 2) + '\n');
  writeFileSync(resolve(out, 'diff.md'), report);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, report, { flag: 'a' });
  console.log(report);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();