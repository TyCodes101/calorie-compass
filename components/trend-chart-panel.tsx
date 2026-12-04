'use client';

import dynamic from 'next/dynamic';

const TrendChart = dynamic(() => import('@/components/trend-chart').then((mod) => mod.TrendChart), {
  ssr: false,
  loading: () => <div className="h-64 w-full rounded-2xl bg-slate-50" />,
});

type TrendPoint = {
  date: string;
  calories: number;
  goal: number;
};

export function TrendChartPanel({ data }: { data: TrendPoint[] }) {
  return <TrendChart data={data} />;
}
