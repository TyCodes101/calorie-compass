import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const hash = /^[0-9a-f]{16}$/;
const projectHost = /^calorie-compass-[a-z0-9-]+-tyler-cox-s-projects1\.vercel\.app$/;

function checkedOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !projectHost.test(url.hostname)
    || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) return null;
  return url.origin;
}

/** @param {{baseUrl?: string, bypass?: string, expectedCommit?: string, fetcher?: typeof fetch}} input */
export async function assertIsolatedDatabase({ baseUrl, bypass, expectedCommit, fetcher = fetch }) {
  const refused = (reason) => ({ ok: false, reason });
  let origin;
  try {
    origin = checkedOrigin(baseUrl);
  } catch {
    return refused('missing or invalid deployment URL');
  }
  if (!origin) return refused('target is outside the approved preview project');

  async function probe(target) {
    let response;
    try {
      response = await fetcher(target + '/api/version', {
        headers: { Accept: 'application/json', ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}) },
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000),
      });
    } catch {
      return refused('version endpoint could not be reached');
    }
    if (!response.ok) return refused('version endpoint returned an unsuccessful status');
    let report;
    try {
      report = await response.json();
    } catch {
      return refused('version response was not JSON');
    }
    if (report?.environment !== 'preview' || report?.database?.source !== 'preview') {
      return refused('version endpoint did not report a preview database');
    }
    const { active, productionVar } = report.database;
    if (typeof active !== 'string' || typeof productionVar !== 'string'
      || !hash.test(active) || !hash.test(productionVar)) return refused('database fingerprints missing or invalid');
    if (active === productionVar) return refused('preview and production fingerprints match');
    const commit = report.git?.commit;
    if (expectedCommit && commit !== expectedCommit) return refused('deployment commit did not match the workflow');
    let canonical;
    try {
      canonical = checkedOrigin(report.deployment?.url);
    } catch {
      return refused('deployment did not report its immutable URL');
    }
    if (!canonical) return refused('deployment did not report its immutable URL');
    return { ok: true, active, productionVar, canonical, commit };
  }

  const first = await probe(origin);
  if (!first.ok || first.canonical === origin) return first;
  const exact = await probe(first.canonical);
  if (!exact.ok) return exact;
  if (exact.canonical !== first.canonical || exact.commit !== first.commit
    || exact.active !== first.active || exact.productionVar !== first.productionVar) {
    return refused('the immutable deployment did not match the initial response');
  }
  return exact;
}

async function main() {
  const result = await assertIsolatedDatabase({
    baseUrl: process.env.SIM_BASE_URL ?? process.env.PREVIEW_BASE_URL,
    bypass: process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
    expectedCommit: process.env.ISOLATION_EXPECTED_COMMIT,
  });
  if (!result.ok) {
    console.error('ISOLATION refused: ' + result.reason);
    return 1;
  }
  if (process.env.GITHUB_ENV) {
    appendFileSync(process.env.GITHUB_ENV, 'SIM_BASE_URL=' + result.canonical + '\nPREVIEW_BASE_URL=' + result.canonical + '\n');
  }
  console.log('ISOLATION ok ' + result.active + ' ' + result.productionVar);
  return 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
