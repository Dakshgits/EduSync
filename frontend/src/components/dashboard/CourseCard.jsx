import { Link } from 'react-router-dom';
import { BookOpen, ClipboardList, GraduationCap, UserRound, Users } from 'lucide-react';
import ProgressBar from '../common/ProgressBar';
import { Badge } from '../common/Badges';

const ACCENTS = ['bg-primary-600', 'bg-violet-500', 'bg-primary-400', 'bg-violet-400', 'bg-slate-500'];
const accent = (id) => ACCENTS[id % ACCENTS.length];

function Shell({ to, id, children, label }) {
  return (
    <Link to={to} aria-label={label} className="card group relative block overflow-hidden p-5 pt-6 transition-all hover:-translate-y-0.5 hover:shadow-pop/40">
      <span className={`absolute inset-x-0 top-0 h-1 ${accent(id)}`} aria-hidden="true" />
      {children}
    </Link>
  );
}

/** Student view: clickable card -> course page with its assignments. */
export function StudentCourseCard({ c }) {
  return (
    <Shell to={`/courses/${c.id}`} id={c.id} label={`Open ${c.code} ${c.title}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-primary-700">{c.code}</p>
          <h3 className="mt-0.5 truncate text-base font-semibold text-ink group-hover:text-primary-700">{c.title}</h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />{c.professor_name}</p>
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600"><BookOpen className="h-[18px] w-[18px]" /></span>
      </div>
      <div className="mt-5">
        <div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>{c.completed} of {c.total_assignments} completed</span><span className="font-medium text-ink">{c.progress_percent}%</span></div>
        <ProgressBar value={c.progress_percent} label={`${c.code} progress`} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <Badge tone="slate"><ClipboardList className="h-3 w-3" aria-hidden="true" />{c.total_assignments} assignment{c.total_assignments === 1 ? '' : 's'}</Badge>
        {c.pending > 0 && <Badge tone="amber">{c.pending} pending</Badge>}
        {c.overdue > 0 && <Badge tone="rose">{c.overdue} overdue</Badge>}
        {c.group_name && <Badge tone="violet"><Users className="h-3 w-3" aria-hidden="true" />{c.group_name}</Badge>}
      </div>
    </Shell>
  );
}

/** Professor view: clickable card -> course management page. */
export function ProfessorCourseCard({ c }) {
  return (
    <Shell to={`/admin/courses/${c.id}`} id={c.id} label={`Open ${c.code} ${c.title}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-primary-700">{c.code}</p>
          <h3 className="mt-0.5 truncate text-base font-semibold text-ink group-hover:text-primary-700">{c.title}</h3>
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600"><BookOpen className="h-[18px] w-[18px]" /></span>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[[GraduationCap, c.student_count, 'Students'], [ClipboardList, c.assignment_count, 'Assignments'], [Users, c.group_count, 'Groups']].map(([Icon, n, l]) => (
          <div key={l} className="rounded-lg bg-slate-50 px-2 py-2"><dt className="sr-only">{l}</dt><dd className="text-base font-semibold text-ink">{n}</dd><p className="text-[11px] text-slate-500" aria-hidden="true">{l}</p></div>
        ))}
      </dl>
      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>{c.submitted} submitted · {c.pending} pending</span><span className="font-medium text-ink">{c.completion_percent}%</span></div>
        <ProgressBar value={c.completion_percent} label={`${c.code} submission completion`} />
      </div>
      {c.overdue > 0 && <p className="mt-3 text-xs font-medium text-rose-600">{c.overdue} overdue</p>}
    </Shell>
  );
}
