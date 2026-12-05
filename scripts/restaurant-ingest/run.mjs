#!/usr/bin/env node
// Official restaurant nutrition ingester.
//
//   node scripts/restaurant-ingest/run.mjs [--only <sourceId>] [--out <dir>] [--apply]
//
// For each allowlisted source (data/restaurant-ingest/sources.json): checks terms flags and
// robots.txt, fetches the document once, logged out, with an identifying User-Agent and a pause
// between requests, extracts text with `pdftotext -layout`, parses rows, runs the label check, and
// writes a review diff against the rows already in data/nutrition-catalog.json. Nothing ships until a person reads
// the diff and runs again with --apply (or commits the reviewed file by hand).
// Sources with `columns: null` only dump extracted text, so a person can set the columns first.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

import { applyCandidates, buildCandidates, diffMarkdown, diffRows, parseNutritionTable, robotsAllows, sourceMayBeFetched } from './core.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
};

const config = JSON.parse(readFileSync(path.join(root, 'data/restaurant-ingest/sources.json'), 'utf8'));
// Reviewed rows live in the verified catalog itself (so search, chat, menu scan and the DB sync all
// use them), with per-row provenance in a sidecar file the catalog schema doesn't need to know about.
const catalogPath = path.join(root, 'data/nutrition-catalog.json');
const provenancePath = path.join(root, 'data/restaurant-ingest/provenance.json');
let catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
let provenance = existsSync(provenancePath) ? JSON.parse(readFileSync(provenancePath, 'utf8')) : {};
const withProvenance = (row) => ({ ...row, ...(provenance[row.id] ?? {}) });
const outDir = path.resolve(option('--out') ?? path.join(root, 'tmp/restaurant-ingest'));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastRequestAt = 0;
async function politeFetch(url) {
  const wait = lastRequestAt + config.delayMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  const response = await fetch(url, { headers: { 'User-Agent': config.userAgent }, redirect: 'follow' });
  return response;
}

const summary = [];
const sources = config.sources.filter((source) => !option('--only') || source.id === option('--only'));
for (const source of sources) {
  const allowed = sourceMayBeFetched(source);
  if (!allowed.ok) {
    summary.push(`### ${source.chain}\n\nSkipped: ${allowed.reason}.\n`);
    continue;
  }
  const url = new URL(source.url);
  const robotsResponse = await politeFetch(`${url.origin}/robots.txt`);
  const robotsText = robotsResponse.ok ? await robotsResponse.text() : '';
  if (robotsResponse.status >= 500) {
    summary.push(`### ${source.chain}\n\nSkipped: robots.txt returned ${robotsResponse.status}, so permission is unknown.\n`);
    continue;
  }
  if (!robotsAllows(robotsText, config.userAgent, url.pathname)) {
    summary.push(`### ${source.chain}\n\nSkipped: robots.txt disallows ${url.pathname}.\n`);
    continue;
  }

  const response = await politeFetch(source.url);
  if (!response.ok) {
    summary.push(`### ${source.chain}\n\nFetch failed: HTTP ${response.status}.\n`);
    continue;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const retrievedAt = new Date().toISOString().slice(0, 10);
  const docPath = path.join(outDir, `${source.id}.pdf`);
  writeFileSync(docPath, bytes);
  const text = execFileSync('pdftotext', ['-layout', docPath, '-'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  writeFileSync(path.join(outDir, `${source.id}.txt`), text);

  if (!source.columns) {
    summary.push(`### ${source.chain}\n\nNo columns configured yet. Extracted text (sha256 ${sha256.slice(0, 12)}) saved for review.\n\n<details><summary>Text</summary>\n\n\`\`\`\n${text.slice(0, 20_000)}\n\`\`\`\n\n</details>\n`);
    continue;
  }

  const parsed = parseNutritionTable(text, source.columns, { variantRows: source.variantRows });
  const { accepted, rejected } = buildCandidates(source, parsed, { retrievedAt, sha256 });
  const previous = catalog.foods.filter((row) => row.sourceId === source.id).map(withProvenance);
  const diff = diffRows(previous, accepted);
  summary.push(diffMarkdown(source, diff, rejected, parsed.skipped.length));
  writeFileSync(path.join(outDir, `${source.id}.candidates.json`), JSON.stringify({ accepted, rejected, skipped: parsed.skipped }, null, 2));

  writeFileSync(path.join(outDir, `${source.id}.meta.json`), JSON.stringify({ sourceId: source.id, retrievedAt, sha256 }, null, 2));
  console.log(`CANDIDATES ${JSON.stringify({ sourceId: source.id, retrievedAt, sha256, accepted })}`);

  if (flag('--apply')) {
    ({ catalog, provenance } = applyCandidates({ catalog, provenance }, source, accepted, { retrievedAt, sha256 }));
  }
}

const report = `## Official restaurant nutrition: review diff\n\n${summary.join('\n')}`;
writeFileSync(path.join(outDir, 'diff.md'), report);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, report, { flag: 'a' });
console.log(report);

if (flag('--apply')) {
  writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
  writeFileSync(provenancePath, JSON.stringify(provenance, null, 2) + '\n');
  console.log('Applied reviewed rows to data/nutrition-catalog.json and data/restaurant-ingest/provenance.json');
}
