import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCatalog, blockingFindings } from '../../lib/nutrition/dataQuality/checks.mjs';
import { normalizeIdentity } from '../../lib/nutrition/dataQuality/identity.mjs';
import { nutritionFields } from './audit-legacy.mjs';
import { auditOptions, readCandidatePackages, readJson, root } from './audit.mjs';

const path = 'data/restaurant-catalog/landing-plan.json';
const catalogPath = 'data/nutrition-catalog.json';
const provenancePath = 'data/restaurant-catalog/provenance.json';
const estimatePath = 'data/restaurant-catalog/estimate-only.json';
const fingerprint = (catalog) => createHash('sha256').update(JSON.stringify(catalog)).digest('hex');

function applyRows(catalog, plan) {
  const changes = new Map(plan.edits.map((edit) => [edit.id, edit]));
  const existingIds = new Set(catalog.foods.map((row) => row.id));
  const existingSources = new Set(catalog.sources.map((source) => source.id));
  return {
    ...catalog,
    sources: [...catalog.sources, ...plan.sources.filter((source) => !existingSources.has(source.id))],
    foods: [
      ...catalog.foods.map((row) => {
        const edit = changes.get(row.id);
        if (!edit) return row;
        const removed = new Set(edit.removeAliases);
        return { ...row, ...edit.patch, aliases: row.aliases.filter((alias) => !removed.has(normalizeIdentity(alias))) };
      }),
      ...plan.additions.filter((row) => !existingIds.has(row.id)),
    ],
  };
}

export function verifyLanding(catalog, plan, options = auditOptions(catalog)) {
  const result = auditCatalog(catalog, {
    ...options,
    provenance: { ...options.provenance, ...plan.provenance },
    estimateOnly: new Set(plan.estimateOnly),
    sourceDrift: Object.fromEntries([
      ...plan.edits.filter((edit) => plan.provenance[edit.id]).map((edit) => [edit.id, edit.patch]),
      ...plan.additions.map((row) => [row.id, row]),
    ]),
  });
  const blockers = blockingFindings(result, {});
  if (blockers.length) {
    throw new Error(`Landing would violate the catalog quality gate: ${JSON.stringify(blockers)}`);
  }
  return result;
}

export function makeLandingPlan(catalog, review, packages, registry, options = auditOptions(catalog)) {
  const dispositions = new Map(review.entries.map((entry) => [entry.rowId, entry]));
  if (dispositions.size !== catalog.foods.length || catalog.foods.some((row) => !dispositions.has(row.id))) {
    throw new Error('Every catalog row needs exactly one reviewed disposition for this revision.');
  }

  const genericOrShared = auditCatalog(catalog, options)
    .filter(({ code }) => code === 'ALIAS_GENERIC' || code === 'ALIAS_SHARED');
  const edits = [];
  const estimateOnly = [];
  const provenance = {};
  const reviewedCandidateIds = new Set();
  for (const row of catalog.foods) {
    const entry = dispositions.get(row.id);
    const removeAliases = [...new Set(genericOrShared.filter((item) => item.rowId === row.id).map((item) => item.detail))];
    const patch = {};
    if (entry.outcome === 'CONFIRMED' || entry.outcome === 'CORRECTED') {
      if (!entry.receipt) throw new Error(`Missing receipt for ${row.id}`);
      Object.assign(patch, entry.patch, { sourceUrl: entry.receipt.sourceUrl, retrievedAt: entry.receipt.retrievedAt });
      provenance[row.id] = entry.receipt;
      if (entry.candidateId) reviewedCandidateIds.add(entry.candidateId);
    } else if (entry.outcome === 'NOT_ON_MENU') {
      patch.active = false;
    } else {
      estimateOnly.push(row.id);
    }
    if (removeAliases.length || Object.keys(patch).length) edits.push({ id: row.id, patch, removeAliases });
  }

  const additions = [];
  const sources = [];
  const originalSourceIds = new Set(catalog.sources.map((source) => source.id));
  for (const pack of packages) {
    for (const candidate of pack.candidates) {
      const row = { ...candidate };
      delete row.heldBack;
      if (reviewedCandidateIds.has(row.id)) continue;
      if (!pack.provenance[row.id]) throw new Error(`Candidate ${row.id} lacks provenance.`);
      provenance[row.id] = pack.provenance[row.id];
      additions.push({ ...row, active: true });
      if (!originalSourceIds.has(row.sourceId)) {
        const registered = registry.find(({ id }) => id === row.sourceId);
        if (!registered) throw new Error(`Candidate source ${row.sourceId} was not reviewed.`);
        sources.push({
          id: registered.id, name: `${registered.chain} official nutrition`, sourceType: 'OFFICIAL_RESTAURANT',
          brand: registered.chain, citation: registered.url, notes: 'Printed nutrition and serving information.',
        });
        originalSourceIds.add(row.sourceId);
      }
    }
  }

  const plan = {
    catalogRef: review.catalogRef,
    expectedBaseSha256: fingerprint(catalog),
    estimateOnly: estimateOnly.sort(),
    edits,
    additions,
    sources,
    provenance,
  };
  const updated = applyRows(catalog, plan);
  plan.expectedResultSha256 = fingerprint(updated);
  verifyLanding(updated, plan, auditOptions(updated, options.now));
  return plan;
}

export function applyLandingPlan(catalog, plan) {
  const hash = fingerprint(catalog);
  if (hash !== plan.expectedBaseSha256 && hash !== plan.expectedResultSha256) {
    throw new Error('Catalog changed since the review. Regenerate the plan from the exact catalog revision.');
  }
  const updated = applyRows(catalog, plan);
  if (fingerprint(updated) !== plan.expectedResultSha256) throw new Error('Landing plan no longer matches its reviewed output.');
  const estimated = new Set(plan.estimateOnly);
  for (const edit of plan.edits) {
    if (estimated.has(edit.id) && nutritionFields.some((field) => field in edit.patch)) {
      throw new Error(`Unverified row ${edit.id} cannot be assigned replacement numbers.`);
    }
  }
  return updated;
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const staged = `${file}.${process.pid}.tmp`;
  writeFileSync(staged, JSON.stringify(value, null, 2) + '\n');
  renameSync(staged, file);
}

export function canApplyLanding(branch, { merged, headSha }, containsCommit) {
  return branch === 'codex/catalog-receipts'
    && (merged === true || (/^[a-f0-9]{40}$/.test(headSha ?? '') && containsCommit(headSha)));
}

function main() {
  const args = process.argv.slice(2);
  const option = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  if (args.includes('--write-plan')) {
    const review = readJson('data/restaurant-catalog/legacy-fixes.json');
    const catalog = JSON.parse(execFileSync('git', ['show', `${review.catalogRef}:${catalogPath}`], { cwd: root, encoding: 'utf8' }));
    const registry = readJson('data/restaurant-catalog/sources.json').sources;
    const plan = makeLandingPlan(catalog, review, readCandidatePackages(), registry);
    writeJson(resolve(root, path), plan);
    console.log(JSON.stringify({ action: 'plan', added: plan.additions.length, estimateOnly: plan.estimateOnly.length, receipts: Object.keys(plan.provenance).length }));
    return;
  }

  const apply = args.includes('--apply');
  const out = option('--out');
  if (apply && out) throw new Error('Choose a scratch output directory or the branch catalog output.');
  if (!apply && !out) throw new Error('Pass --out=<scratch directory> to materialize the landing plan.');
  if (apply) {
    const pull = JSON.parse(execFileSync('gh', ['api', 'repos/TyCodes101/calorie-compass/pulls/96',
      '--jq', '{merged, headSha: .head.sha}'], { cwd: root, encoding: 'utf8' }));
    const branch = execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim();
    const containsCommit = (sha) => spawnSync('git', ['merge-base', '--is-ancestor', sha, 'HEAD'],
      { cwd: root, stdio: 'ignore' }).status === 0;
    if (!canApplyLanding(branch, pull, containsCommit)) {
      throw new Error('Apply requires the current PR #96 head on codex/catalog-receipts or a merged PR #96.');
    }
  }
  const input = option('--input');
  if (apply && input) throw new Error('The branch catalog is the input when applying in place.');
  const catalog = input ? JSON.parse(readFileSync(resolve(input), 'utf8')) : readJson(catalogPath);
  const plan = readJson(path);
  const updated = applyLandingPlan(catalog, plan);
  verifyLanding(updated, plan);
  if (apply) {
    writeJson(resolve(root, provenancePath), plan.provenance);
    writeJson(resolve(root, estimatePath), plan.estimateOnly);
    writeJson(resolve(root, catalogPath), updated);
  } else {
    writeJson(resolve(out, 'nutrition-catalog.json'), updated);
    writeJson(resolve(out, 'provenance.json'), plan.provenance);
    writeJson(resolve(out, 'estimate-only.json'), plan.estimateOnly);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();