type MacroProgressProps = {
  label: string;
  current: number;
  goal: number;
  percent: number;
  /** CSS colour for the bar and dot, for example `var(--mm-protein)`. */
  color: string;
};

// Whole grams, rounded the same way the iOS app shows them.
function formatMacroValue(value: number) {
  return `${Math.round(value)}`;
}

export function MacroProgress({ label, current, goal, percent, color }: MacroProgressProps) {
  const clampedPercent = Math.max(0, Math.min(percent, 100));
  const currentValue = formatMacroValue(current);
  const goalValue = formatMacroValue(goal);

  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-slate-700">
          <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />
          {label}
        </span>
        <span className="mm-numeric text-[0.8125rem] mm-secondary">{percent}%</span>
      </div>
      <p className="mm-numeric mt-1 text-[1.375rem] font-bold text-slate-950">
        {currentValue}
        <span className="text-sm font-semibold mm-tertiary"> / {goalValue}g</span>
      </p>
      <div
        className="mm-track mt-2"
        role="progressbar"
        aria-label={`${label} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedPercent}
        aria-valuetext={`${currentValue} of ${goalValue} grams`}
      >
        <div className="mm-fill" style={{ width: `${clampedPercent}%`, background: color }} />
      </div>
    </div>
  );
}
