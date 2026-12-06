// Runs the adversarial Food Search and chat-logging queries against a live deployment and grades
// every result for wrong foods, false "exact/verified" labels, impossible macros and wrong portions.
// Usage: SIM_BASE_URL=https://<deployment> SWEEP=search|chat|all node scripts/sweep-adversarial.mjs
import { readFileSync } from 'node:fs';
import { chatCases, gradeChat, gradeSearch, hasSearchReleaseFailure, searchCases } from '../tests/fixtures/adversarial-food-queries.mjs';
import { gradeMeal } from '../tests/fixtures/simulated-users.mjs';
import baseline from '../tests/fixtures/search-coverage-baseline.json' with { type: 'json' };

const baseUrl = (process.env.SIM_BASE_URL ?? '').trim().replace(/\/$/, '');
if (!baseUrl) {
  process.stdout.write('SIM_BASE_URL is not configured; sweep skipped.\n');
  process.exit(0);
}
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();
const sweep = (process.env.SWEEP ?? 'all').trim();
const preview = new URL(baseUrl);
const only = process.env.SWEEP_ONLY;
const focusedSearch = only === 'rerun' || only === 'rerun-catalog';
const diagnosticsToken = preview.protocol === 'https:' && /^calorie-compass-[a-z0-9]+-tyler-cox-s-projects1\.vercel\.app$/.test(preview.hostname)
  ? process.env.SWEEP_DIAGNOSTICS_TOKEN?.trim()
  : undefined;
const concurrency = Number(process.env.SIM_CONCURRENCY ?? 4);
// Food Search spends AI budget per request (20 per user per minute). Pace searches like a person
// so results reflect the normal AI-assisted path, not the rate-limited fallback.
const searchIntervalMs = Number(process.env.SWEEP_SEARCH_INTERVAL_MS ?? 3500);
// Each guest has a daily AI budget. Rotate guests so the sweep measures real behavior, not
// "AI disabled because one guest made 400 requests".
if (!Number.isSafeInteger(searchIntervalMs) || searchIntervalMs < (focusedSearch ? 15_000 : 3_500)) {
  throw new Error('Search interval is below the allowed minimum or is invalid.');
}
const requestsPerGuest = Number(process.env.SWEEP_REQUESTS_PER_GUEST ?? 90);
let cookie = '';
let requestsOnCookie = 0;

function headers(json) {
  if (requestsOnCookie >= requestsPerGuest) {
    cookie = '';
    requestsOnCookie = 0;
  }
  requestsOnCookie += 1;
  return {
    Accept: 'application/json',
    'X-Calorie-Compass-Client': 'user-simulation',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}),
    ...(cookie ? { Cookie: cookie } : {}),
  };
}

async function call(path, init, attempts = 3) {
  let waited = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const requestHeaders = headers(Boolean(init?.body));
      if (diagnosticsToken && path.startsWith('/api/food-search?')) requestHeaders['x-sweep-diagnostics'] = diagnosticsToken;
      const response = await fetch(`${baseUrl}${path}`, { ...init, headers: requestHeaders, redirect: 'error', signal: AbortSignal.timeout(45_000) });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie && !cookie) cookie = setCookie.split(';')[0];
      if (attempts > 1 && response.status === 429 && waited < 240_000) {
        const waitMs = Math.min(65_000, Math.max(1, Number(response.headers.get('retry-after')) || 10) * 1000 + 250);
        waited += waitMs;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        attempt -= 1;
        continue;
      }
      if (response.status >= 500 || response.status === 429) throw new Error(`status ${response.status}`);
      return { status: response.status, body: await response.json() };
    } catch (error) {
      if (attempt + 1 === attempts) return { status: 0, body: null, error: error instanceof Error ? error.message : 'failed' };
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  return { status: 0, body: null };
}

async function pool(jobs, run) {
  let cursor = 0;
  const out = [];
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      out.push(await run(job));
    }
  }));
  return out;
}

function tally(results) {
  const outcomes = {};
  const codes = {};
  for (const result of results) {
    outcomes[result.outcome] = (outcomes[result.outcome] ?? 0) + 1;
    for (const issue of result.issues) codes[issue.code] = (codes[issue.code] ?? 0) + 1;
  }
  return { total: results.length, outcomes, issue_codes: codes };
}

const summaryLines = [];
const failures = [];
const limit = (name, fallback) => (process.env[name] ? Number(process.env[name]) : fallback);

if (sweep === 'all' || sweep === 'search') {
  const searchPool = (jobs, run) => (searchIntervalMs > 0
    ? jobs.reduce(async (acc, job) => {
      const out = await acc;
      const started = Date.now();
      out.push(await run(job));
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, searchIntervalMs - (Date.now() - started))));
      return out;
    }, Promise.resolve([]))
    : pool(jobs, run));
  const allCases = new Map(searchCases.map((testCase) => [testCase.q, testCase]));
  const failingQueries = new Set(baseline.map(({ q }) => q));
  let cases = only === 'failing' ? searchCases.filter(({ q }) => failingQueries.has(q)) : searchCases;
  if (focusedSearch) {
    const file = only === 'rerun' ? 'search-rerun.json' : 'search-rerun-catalog.json';
    const list = JSON.parse(readFileSync(new URL('../tests/fixtures/' + file, import.meta.url), 'utf8'));
    if (!Array.isArray(list) || list.length === 0 || list.length > 110) throw new Error('Invalid focused search list.');
    const seen = new Set();
    cases = list.map((entry) => {
      const testCase = typeof entry === 'string' ? allCases.get(entry) : only === 'rerun-catalog' ? entry : null;
      if (!testCase?.q || !testCase.want || seen.has(testCase.q)) throw new Error('Unknown or duplicate focused query.');
      seen.add(testCase.q);
      return testCase;
    });
  }
  const mainRightValues = JSON.parse(process.env.SWEEP_MAIN_RIGHT || '[]');
  if (!Array.isArray(mainRightValues) || mainRightValues.some((query) => !allCases.has(query)) || (only === 'rerun' && !mainRightValues.length)) {
    throw new Error('Invalid saved main coverage list.');
  }
  const mainRight = new Set(mainRightValues);
  const coverageRegressions = [];
  const gradeResponse = (testCase, { body, error, status }) => {
    const grade = body ? gradeSearch(testCase, body) : { outcome: 'error', issues: [{ code: 'HTTP', detail: error ?? `status ${status}` }], results: [] };
    if (testCase.genericOnly && grade.results.some((result) =>
      result.restaurant || result.sourceType === 'OFFICIAL_RESTAURANT'
      || result.items?.some((item) => item.source_type === 'OFFICIAL_RESTAURANT'))) {
      grade.issues.push({ code: 'WRONG_TOP_BADGED', detail: 'A generic query returned a restaurant item.' });
      grade.outcome = 'wrong';
    }
    return grade;
  };
  const results = await searchPool(cases, async (testCase) => {
    const path = `/api/food-search?q=${encodeURIComponent(testCase.q)}`;
    let grade = gradeResponse(testCase, await call(path));
    if (grade.outcome === 'empty' && mainRight.has(testCase.q)) {
      const originalIssues = grade.issues;
      await new Promise((resolve) => setTimeout(resolve, searchIntervalMs));
      grade = gradeResponse(testCase, await call(path, undefined, 1));
      if (grade.outcome === 'empty') coverageRegressions.push({ q: testCase.q, issues: grade.issues });
      process.stdout.write(`SWEEPCOVERAGE ${JSON.stringify({ q: testCase.q, first: originalIssues, retry: grade.outcome, issues: grade.issues })}\n`);
    }
    const record = {
      q: testCase.q,
      outcome: grade.outcome,
      issues: grade.issues,
      top: grade.results.slice(0, 3).map((result) => `${result.name} | ${result.sourceLabel} | ${result.calories} kcal/${result.servingQuantity} ${result.servingUnit}`),
    };
    process.stdout.write(`SWEEPSEARCH ${JSON.stringify(record)}\n`);
    return record;
  });
  const summary = tally(results);
  process.stdout.write(`SWEEPSEARCHSUMMARY ${JSON.stringify(summary)}\n`);
  const confidentWrong = results.filter(hasSearchReleaseFailure).length;
  const searchErrors = summary.outcomes.error ?? 0;
  const searchEmpty = summary.outcomes.empty ?? 0;
  if (confidentWrong > limit('SWEEP_MAX_CONFIDENT_WRONG', 0)) failures.push(`search: ${confidentWrong} critical identity, label, or nutrition failures`);
  if (searchErrors > (only === 'rerun' ? 3 : limit('SWEEP_MAX_ERRORS', 10))) failures.push(`search: ${searchErrors} HTTP errors`);
  // Open Food Facts rate-limits under sweep load, so empties get a generous ceiling.
  if (searchEmpty > limit('SWEEP_MAX_EMPTY', 110)) process.stdout.write(`SWEEPWARNING search: ${searchEmpty} empty\n`);
  if (only === 'rerun') {
    process.stdout.write(`SWEEPCOVERAGE_SUMMARY ${JSON.stringify(coverageRegressions)}\n`);
    if (coverageRegressions.length > 5) failures.push(`search: ${coverageRegressions.length} confirmed coverage regressions`);
  }
  summaryLines.push('## Food Search sweep', '', '```json', JSON.stringify(summary, null, 2), '```', '', '| query | outcome | issues |', '| --- | --- | --- |');
  for (const r of results.filter((x) => x.outcome !== 'right')) summaryLines.push(`| ${r.q} | ${r.outcome} | ${r.issues.map((i) => `${i.code}: ${i.detail}`).join('; ').replace(/\|/g, '/')} |`);
}

if (sweep === 'all' || sweep === 'chat') {
  cookie = '';
  requestsOnCookie = 0;
  const results = await pool(chatCases, async (testCase) => {
    const turns = testCase.turns ?? [testCase];
    let state = { mealType: 'lunch' };
    const history = [];
    let last = null;
    for (const turn of turns) {
      history.push({ role: 'user', text: turn.text });
      last = await call('/api/meal-assistant', {
        method: 'POST',
        body: JSON.stringify({ message: turn.text, state, conversationHistory: history.slice(-12) }),
      });
      if (!last.body) break;
      state = last.body.next_state ?? state;
      if (last.body.assistant_reply) history.push({ role: 'assistant', text: last.body.assistant_reply });
    }
    const graded = turns[turns.length - 1];
    let grade;
    if (!last?.body) {
      grade = { outcome: 'error', issues: [{ code: 'HTTP', detail: last?.error ?? `status ${last?.status}` }], items: [] };
    } else {
      grade = gradeChat(graded, last.body, gradeMeal);
    }
    const record = {
      id: testCase.id,
      text: turns.map((turn) => turn.text).join(' -> '),
      outcome: grade.outcome,
      issues: grade.issues,
      reply: last?.body?.assistant_reply?.slice(0, 160) ?? null,
      items: grade.items.map((item) => ({
        name: item.food_name,
        qty: item.quantity,
        unit: item.unit,
        kcal: Math.round(Number(item.calories)),
        p: item.protein,
        c: item.carbs,
        f: item.fat,
        review: item.review_status ?? null,
        label: item.confidence_label,
        source: item.source_type,
      })),
    };
    process.stdout.write(`SWEEPCHAT ${JSON.stringify(record)}\n`);
    return record;
  });
  const summary = tally(results);
  process.stdout.write(`SWEEPCHATSUMMARY ${JSON.stringify(summary)}\n`);
  const chatWrong = summary.outcomes.wrong ?? 0;
  const chatTrustedWrong = results.filter((r) => r.issues.some((issue) => ['PORTION_CONFIDENT', 'EXTRA_CONFIDENT', 'WRONG_CONFIDENT'].includes(issue.code))).length;
  process.stdout.write(`SWEEPCHATTRUSTEDWRONG ${chatTrustedWrong}\n`);
  if (chatTrustedWrong > limit('SWEEP_MAX_CHAT_TRUSTED_WRONG', 0)) failures.push(`chat: ${chatTrustedWrong} wrong while labeled Verified or Matched`);
  const chatErrors = summary.outcomes.error ?? 0;
  if (chatWrong > limit('SWEEP_MAX_CHAT_WRONG', 6)) failures.push(`chat: ${chatWrong} wrong`);
  if (chatErrors > limit('SWEEP_MAX_ERRORS', 10)) failures.push(`chat: ${chatErrors} HTTP errors`);
  summaryLines.push('## Chat logging sweep', '', '```json', JSON.stringify(summary, null, 2), '```', '', '| case | outcome | issues |', '| --- | --- | --- |');
  for (const r of results.filter((x) => !String(x.outcome).startsWith('right') && x.outcome !== 'clarified_ok')) summaryLines.push(`| ${r.text.replace(/\|/g, '/')} | ${r.outcome} | ${r.issues.map((i) => `${i.code}: ${i.detail}`).join('; ').replace(/\|/g, '/')} |`);
}

if (process.env.GITHUB_STEP_SUMMARY && summaryLines.length) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryLines.join('\n')}\n`);
}

if (failures.length) {
  process.stdout.write(`SWEEPFAILED ${JSON.stringify(failures)}\n`);
  process.exitCode = 1;
}
