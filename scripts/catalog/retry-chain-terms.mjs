import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { robotsAllows } from '../restaurant-ingest/core.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const config = (file) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const retryIds = [
  'chickfila', 'tacobell', 'wendys', 'burgerking', 'subway', 'dominos', 'pizzahut', 'popeyes', 'kfc',
  'jackinthebox', 'whataburger', 'wingstop', 'jimmyjohns', 'zaxbys', 'firehousesubs', 'elpolloloco', 'cava',
].map((name) => `${name}_official`);
const blocker = /\b(?:verify (?:that )?you are human|just a moment|access denied|checking your browser|captcha|unusual traffic)\b/i;
const prohibited = /(?:\b(?:robots?|spiders?|scrapers?|web crawlers?|automated (?:access|means|device|tools?)|data mining)\b|\b(?:personal and non.?commercial|personal,? non.?commercial|commercial use|written permission|prior written consent)\b)/i;
const limitation = /\b(?:not|prohibit(?:ed|s)?|forbid(?:s|den)?|without|only|solely|require[sd]|personal)\b/i;

export function classifyTerms(text, status, title = '') {
  if (status === 403 || status === 429 || blocker.test(title) || blocker.test(text.slice(0, 450))) {
    return { status: 'BLOCKED', note: 'The terms endpoint denied access or returned a challenge.' };
  }
  if (status !== 200) return { status: 'NO_ACCESS', note: `Terms endpoint returned HTTP ${status}.` };
  const excerpts = text.split(/\n+|(?<=[.!?])\s+/).map((line) => line.trim())
    .filter((line) => prohibited.test(line) && limitation.test(line)).slice(0, 2)
    .map((line) => line.slice(0, 280));
  return excerpts.length
    ? { status: 'NO_ACCESS', note: 'Candidate restriction requires review.', excerpts }
    : { status: 'NO_ACCESS', note: 'The rendered text did not establish permission for the automated catalog use.' };
}

export function termsRetrySelection(sources) {
  return retryIds.map((id) => sources.find((source) => source.id === id)).filter((source) =>
    source && !source.termsReviewed && ['NO_ACCESS', 'URL_NOT_FOUND'].includes(source.status) && source.termsUrl);
}

async function visitTerms(browser, source, userAgent) {
  const pageUrl = new URL(source.termsUrl);
  const brandDomain = (name) => name.split('.').slice(-2).join('.');
  const nutritionDomain = new URL(source.url).hostname;
  if (brandDomain(pageUrl.hostname) !== brandDomain(nutritionDomain)) {
    return { status: 'NO_ACCESS', note: 'The terms host is outside the reviewed chain domain.' };
  }
  if (pageUrl.protocol !== 'https:' || pageUrl.username || pageUrl.password || pageUrl.port) {
    return { status: 'NO_ACCESS', note: 'Expected a logged-out HTTPS terms URL.' };
  }
  const response = await fetch(`${pageUrl.origin}/robots.txt`, {
    headers: { 'User-Agent': userAgent }, redirect: 'manual', signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 403 || response.status === 429) return classifyTerms('', response.status);
  if (!response.ok && response.status !== 404) return { status: 'NO_ACCESS', note: `robots.txt gave HTTP ${response.status}.` };
  const policy = response.ok ? (await response.text()).slice(0, 500_000) : '';
  if (blocker.test(policy.slice(0, 450))) return classifyTerms(policy, 200);
  if (!robotsAllows(policy, userAgent, pageUrl.pathname + pageUrl.search)) {
    return { status: 'NO_ACCESS', note: 'robots.txt disallows the terms page.' };
  }
  const context = await browser.newContext({ userAgent, serviceWorkers: 'block', acceptDownloads: false });
  let blockedStatus = null;
  try {
    const page = await context.newPage();
    page.on('response', (received) => {
      if (received.status() === 403 || received.status() === 429) blockedStatus = received.status();
    });
    await context.route('**/*', (route) => {
      const request = route.request();
      const target = new URL(request.url());
      if (blockedStatus || target.origin !== pageUrl.origin || request.method() !== 'GET'
        || (request.isNavigationRequest() && target.href !== pageUrl.href)
        || !robotsAllows(policy, userAgent, target.pathname + target.search)) return route.abort();
      const headers = { ...request.headers() };
      delete headers.cookie;
      delete headers.authorization;
      return route.continue({ headers });
    });
    const result = await page.goto(pageUrl.href, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    if (blockedStatus) return classifyTerms('', blockedStatus);
    try {
      await page.waitForFunction(() => (document.body?.innerText?.length ?? 0) > 700, { timeout: 6_000 });
    } catch {
      // A shell or an incomplete text is still insufficient to grant access.
    }
    const text = await page.locator('body').innerText({ timeout: 5_000 });
    return classifyTerms(text, blockedStatus ?? result?.status() ?? 0, await page.title());
  } catch {
    return blockedStatus ? classifyTerms('', blockedStatus) : { status: 'NO_ACCESS', note: 'The terms page could not be rendered on its reviewed origin.' };
  } finally {
    await context.close();
  }
}

async function main() {
  if (!process.env.GITHUB_ACTIONS) throw new Error('Live terms reads only run in GitHub Actions.');
  const upstream = config('data/restaurant-ingest/sources.json');
  const sources = termsRetrySelection(config('data/restaurant-catalog/sources.json').sources);
  const out = resolve(root, 'tmp/chain-terms/results.json');
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const [index, source] of sources.entries()) {
      if (index) await sleep(10_000);
      let result;
      try {
        result = await visitTerms(browser, source, upstream.userAgent);
      } catch {
        result = { status: 'NO_ACCESS', note: 'The connection or robots check could not be verified.' };
      }
      results.push({ chain: source.chain, id: source.id, termsUrl: source.termsUrl, checkedAt: new Date().toISOString().slice(0, 10), ...result });
      console.log(`${source.chain}: ${result.status}`);
    }
  } finally {
    await browser.close();
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();