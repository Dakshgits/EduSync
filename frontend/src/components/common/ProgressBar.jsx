/** Continuous bar, or one segment per member when `segments` (array of booleans) is given. */
export default function ProgressBar({ value = 0, segments, label, className = '', tall = false }) {
  const done = value >= 100;
  const color = done ? 'bg-emerald-500' : value > 0 ? 'bg-primary-500' : 'bg-slate-300';
  const h = tall ? 'h-2.5' : 'h-2';
  return (
    <div className={className}>
      <div className={`flex ${h} gap-1`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label || 'Progress'}>
        {segments && segments.length > 0 ? (
          segments.map((on, i) => <div key={i} className={`h-full flex-1 rounded-full transition-colors duration-500 ${on ? (done ? 'bg-emerald-500' : 'bg-primary-500') : 'bg-slate-200'}`} />)
        ) : (
          <div className="h-full w-full overflow-hidden rounded-full bg-slate-200">
            <div className={`h-full rounded-full transition-all duration-700 ease-out ${color}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
