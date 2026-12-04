import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flame, Plus, ShieldCheck, Sparkles, Target, UtensilsCrossed } from 'lucide-react';

import { TrendChartPanel } from '@/components/trend-chart-panel';
import { getInsightsData } from '@/lib/insights';

export const dynamic = 'force-dynamic';

export default async function InsightsPage() {
  const insights = await getInsightsData();

  if (!insights) {
    redirect('/onboarding');
  }

  const dailyCards = [
    {
      label: 'Calories eaten',
      value: `${insights.dailyOverview.caloriesEaten}`,
      supporting: 'Updates from today’s saved meals.',
      icon: Flame,
    },
    {
      label: 'Remaining today',
      value: `${insights.dailyOverview.remainingCalories}`,
      supporting: 'A calmer guide than chasing perfection meal by meal.',
      icon: Target,
    },
    {
      label: 'Protein progress',
      value: `${insights.dailyOverview.proteinProgress.current} / ${insights.dailyOverview.proteinProgress.goal}g`,
      supporting: `${insights.dailyOverview.proteinProgress.percent}% of today’s target.`,
      icon: Sparkles,
    },
    {
      label: 'Meals logged',
      value: `${insights.dailyOverview.mealsLogged}`,
      supporting: insights.dailyOverview.loggingStreak
        ? `${insights.dailyOverview.loggingStreak}-day logging streak.`
        : 'Your streak starts once you log on consecutive days.',
      icon: UtensilsCrossed,
    },
    {
      label: 'Trust coverage',
      value: insights.dailyOverview.trustCoverage.totalCount
        ? `${insights.dailyOverview.trustCoverage.percent}%`
        : 'No meals yet',
      supporting: insights.dailyOverview.trustCoverage.totalCount
        ? insights.dailyOverview.trustCoverage.estimatedSummary
        : 'Once meals are logged, this shows how much matched structured nutrition sources.',
      icon: ShieldCheck,
    },
    {
      label: 'Macro balance',
      value: insights.dailyOverview.macroBalance,
      supporting: 'A simple read on how today is leaning so far.',
      icon: Sparkles,
    },
  ];

  const summaryCards = [
    ['Logging days', insights.weeklyTrends.loggingDays],
    ['Calorie consistency', insights.weeklyTrends.calorieConsistency],
    ['Protein consistency', insights.weeklyTrends.proteinConsistency],
    ['Consistency score', insights.weeklyTrends.consistencyScore],
    ['Calories trend', insights.weeklyTrends.calorieTrend],
    ['Protein trend', insights.weeklyTrends.proteinTrend],
    ['Average calories', insights.weeklyTrends.averageCalories],
    ['Average protein', insights.weeklyTrends.averageProtein],
    ['Repeat pattern', insights.weeklyTrends.topMealType],
  ] as const;

  return (
    <div className="app-page app-screen-wide flex min-w-0 flex-col gap-5 py-6 md:gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="mm-title md:text-[2rem]">Insights</h1>
          <p className="mt-1 max-w-xl text-sm mm-secondary">The patterns behind your logging, without the fitness noise.</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <Link href="/history" className="mm-link inline-flex min-h-11 items-center text-sm">
            Review history
          </Link>
          <Link href="/logger" className="app-button-primary inline-flex min-h-11 flex-1 items-center justify-center gap-2 px-5 text-[0.9375rem] font-semibold sm:flex-none">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log a meal
          </Link>
        </div>
      </header>

      <section className="app-card min-w-0 rounded-[24px] p-5 md:p-6" aria-labelledby="insights-today-heading">
        <h2 id="insights-today-heading" className="mm-headline">Today</h2>
        <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {dailyCards.map((card) => {
            const Icon = card.icon;
            return (
              <article key={card.label} className="app-stat-card min-w-0">
                <p className="flex items-center gap-1.5 text-[0.8125rem] font-medium mm-secondary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {card.label}
                </p>
                <p className="mm-numeric mt-1.5 break-words text-[1.625rem] font-bold leading-tight text-slate-950">{card.value}</p>
                <p className="mt-1 text-[0.8125rem] leading-5 mm-secondary">{card.supporting}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid min-w-0 gap-5 md:gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="app-card min-w-0 rounded-[24px] p-5 md:p-6">
          <div className="mb-4 flex min-w-0 flex-wrap items-baseline justify-between gap-2">
            <h2 className="mm-headline">Calories vs goal</h2>
            <p className="mm-numeric text-[0.8125rem] mm-secondary">{insights.weeklyTrends.averageMealsPerDay}</p>
          </div>
          <TrendChartPanel data={insights.weeklyTrends.chart} />
        </div>

        <div className="app-card min-w-0 rounded-[24px] p-5 md:p-6">
          <h2 className="mm-headline">This week</h2>
          <dl className="mm-list mt-2">
            {summaryCards.map(([label, value]) => (
              <div key={label} className="flex min-w-0 items-baseline justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-sm mm-secondary">{label}</dt>
                <dd className="mm-numeric min-w-0 break-words text-right text-sm font-semibold text-slate-950">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="min-w-0" aria-labelledby="insights-highlights-heading">
        <h2 id="insights-highlights-heading" className="mm-headline px-1">Worth acting on</h2>
        <div className="mt-3 grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {insights.patternCards.map((card) => (
            <article key={card.title} className="app-card min-w-0 rounded-[20px] p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[0.8125rem] font-semibold mm-secondary">{card.title}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${card.tone === 'live' ? 'bg-emerald-50 text-emerald-800' : 'bg-sky-50 text-sky-800'}`}
                >
                  {card.tone === 'live' ? 'Live' : 'Guide'}
                </span>
              </div>
              <p className="mt-2 text-[0.9375rem] font-semibold leading-6 text-slate-950">{card.detail}</p>
              <p className="mt-1 text-[0.8125rem] leading-5 mm-secondary">{card.supporting}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
