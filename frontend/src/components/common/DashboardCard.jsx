const TONES = { indigo: 'bg-primary-50 text-primary-600', emerald: 'bg-emerald-50 text-emerald-600', amber: 'bg-amber-50 text-amber-600', rose: 'bg-rose-50 text-rose-600', slate: 'bg-slate-100 text-slate-600' };

export default function DashboardCard({ icon: Icon, label, value, hint, tone = 'indigo' }) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm text-slate-500">{label}</p>
          <p className="mt-1.5 truncate text-2xl font-semibold tracking-tight text-ink">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        {Icon && <div className={`hidden h-9 w-9 shrink-0 place-items-center rounded-lg sm:grid ${TONES[tone]}`} aria-hidden="true"><Icon className="h-[18px] w-[18px]" /></div>}
      </div>
    </div>
  );
}
