import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { calculateGoalTargets } from '@/lib/growth-metrics';
import { describe, expect, it, vi } from 'vitest';

import { POST as parseMeal } from '@/app/api/ai/parse-meal/route';
import { POST as mealAssistant } from '@/app/api/meal-assistant/route';
import { sumNutrition, toProgressValue } from '@/lib/nutrition';

const mocks = vi.hoisted(() => ({ runMealAssistant: vi.fn(), parseMealText: vi.fn() }));
vi.mock('@/lib/ai/runMealAssistant', () => ({ runMealAssistant: mocks.runMealAssistant }));
vi.mock('@/lib/ai/openai', () => ({ parseMealText: mocks.parseMealText }));

describe('App Review readiness', () => {
  it('uses adult reference goals and uses maintenance for teen weight-loss requests', () => {
    const input = { weightLbs: 63 / 0.45359237, heightCm: 165, age: 30, sex: 'FEMALE', activityLevel: 'MODERATE' } as const;
    const adult = calculateGoalTargets({ ...input, goal: 'MAINTAIN' });
    expect(adult.dailyCalorieGoal).toBe(2093);
    expect(Math.abs(adult.dailyCalorieGoal - (adult.proteinGoal * 4 + adult.carbsGoal * 4 + adult.fatGoal * 9))).toBeLessThan(10);
    const teen = { ...input, age: 15, ratePerWeekLbs: 2 };
    expect(calculateGoalTargets({ ...teen, goal: 'LOSE_WEIGHT' }).dailyCalorieGoal)
      .toBe(calculateGoalTargets({ ...teen, goal: 'MAINTAIN' }).dailyCalorieGoal);
  });

  it.each([parseMeal, mealAssistant])('returns the consent code before calling AI', async (handler) => {
    const response = await handler(new Request('https://example.com', {
      method: 'POST',
      headers: { 'x-macromesh-ai-consent': 'denied' },
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ code: 'AI_CONSENT_REQUIRED' });
    expect(mocks.parseMealText).not.toHaveBeenCalled();
    expect(mocks.runMealAssistant).not.toHaveBeenCalled();
  });

  it('declares the collected data and UserDefaults reason in a valid privacy plist', () => {
    const manifest = readFileSync(resolve('ios/CalorieCompass/PrivacyInfo.xcprivacy'), 'utf8');
    const document = new DOMParser().parseFromString(manifest, 'application/xml');
    expect(document.querySelector('parsererror')).toBeNull();
    expect(document.documentElement.tagName).toBe('plist');
    const declarations = Array.from(document.querySelectorAll('key'), (key) => key.textContent);
    expect(declarations).toEqual(expect.arrayContaining([
      'NSPrivacyTracking', 'NSPrivacyTrackingDomains', 'NSPrivacyCollectedDataTypes',
      'NSPrivacyAccessedAPITypes', 'NSPrivacyAccessedAPITypeReasons',
    ]));
    const dataTypes = Array.from(document.querySelectorAll('string'), (entry) => entry.textContent);
    expect(dataTypes).toEqual(expect.arrayContaining([
      'NSPrivacyCollectedDataTypeName', 'NSPrivacyCollectedDataTypeHealth',
      'NSPrivacyCollectedDataTypeProductInteraction', 'NSPrivacyCollectedDataTypeOtherDiagnosticData',
      'NSPrivacyAccessedAPICategoryUserDefaults', 'CA92.1',
    ]));
  });

  it('excludes unfinished feature copy from shipping Swift source', () => {
    const dir = resolve('ios/CalorieCompass');
    const banned = /"(?:[^"\\n]*)(?:TestFlight Beta|not enabled in this build|coming soon|before App Store account tooling)(?:[^"\\n]*)"/i;
    for (const file of readdirSync(dir).filter((file) => file.endsWith('.swift'))) {
      expect(readFileSync(resolve(dir, file), 'utf8'), file).not.toMatch(banned);
    }
  });

  it('keeps full precision when summing and clamps display progress', () => {
    const items = Array.from({ length: 30 }, () => ({ calories: 1.2451, protein: 0.026 }));
    expect(sumNutrition(items)).toMatchObject({
      calories: expect.closeTo(37.353, 8),
      protein: expect.closeTo(0.78, 8),
    });
    expect(toProgressValue(-40, 25)).toBe(0);
    expect(toProgressValue(40, 25)).toBe(100);
    expect(toProgressValue(40, Infinity)).toBe(0);
  });
});
