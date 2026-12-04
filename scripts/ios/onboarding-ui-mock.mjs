import { createServer } from 'node:http';

const defaults = { name: 'Guest', goal: 'MAINTAIN', activityLevel: 'MODERATE', dailyCalorieGoal: 2200, proteinGoal: 160 };
const profiles = new Map();
const meals = new Map();
const usage = new Map();

createServer(async (request, response) => {
  const [, run, ...parts] = new URL(request.url, 'http://127.0.0.1:8766').pathname.split('/');
  const path = '/' + parts.join('/');
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  const body = async () => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  };
  const profile = profiles.get(run);
  const session = { user: { id: 'onboarding-test-guest', name: 'Guest', mode: 'guest' } };
  if (path === '/api/session') return send(200, session);
  if (path === '/api/profile' && request.method === 'PATCH') {
    const candidate = await body();
    if (candidate.age !== 35 || candidate.heightCm !== 170 || Math.abs(candidate.weightLbs - 150) > 0.1 ||
        candidate.dailyCalorieGoal !== 2309 || candidate.proteinGoal !== 135) {
      return send(400, { error: 'The setup did not save the expected profile and calorie formula inputs.' });
    }
    profiles.set(run, candidate);
    return send(200, candidate);
  }
  if (path === '/api/profile') return send(200, { ...(profile ?? defaults), hasPersonalTargets: Boolean(profile) });
  if (path === '/api/dashboard') {
    const meal = meals.get(run);
    return send(200, {
      calories: meal?.totalCalories ?? 0, goalCalories: (profile ?? defaults).dailyCalorieGoal,
      mealCount: meal ? 1 : 0, recentMeals: meal ? [meal] : [],
      streaks: { currentStreakDays: meal ? 1 : 0, mealsLoggedThisWeek: meal ? 1 : 0, proteinGoalHitDaysThisWeek: 0 },
    });
  }
  if (path === '/api/reusable-meals') return send(200, { favoriteMeals: [], recentMeals: [] });
  if (path === '/api/meals' && request.method === 'POST') {
    if (!profile) return send(409, { error: 'Expected personal targets first.' });
    const meal = await body();
    if (meal.items?.length !== 1 || !meal.idempotency_key) return send(400, { error: 'Expected one confirmed item.' });
    const entry = {
      id: 'first-meal', mealType: meal.meal_type, rawText: meal.items[0].food_name, createdAt: new Date().toISOString(),
      totalCalories: meal.items[0].calories, items: meal.items,
    };
    meals.set(run, entry);
    return send(200, { meal: entry });
  }
  if (path === '/api/meals') return send(200, { meals: meals.has(run) ? [meals.get(run)] : [] });
  if (path === '/api/events' && request.method === 'POST') {
    const batch = (await body()).events;
    usage.set(run, [...(usage.get(run) ?? []), ...batch]);
    return send(202, { accepted: batch.length });
  }
  if (path === '/api/events') return send(200, { events: usage.get(run) ?? [] });
  return send(404, { error: 'Not found in onboarding test server.' });
}).listen(8766, '127.0.0.1');
