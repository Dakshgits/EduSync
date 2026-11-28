import { Link } from 'react-router-dom';
import { CalendarClock, ExternalLink, UserRound, Users } from 'lucide-react';
import { Badge, StudentStateBadge, TypeBadge } from '../common/Badges';
import ProgressBar from '../common/ProgressBar';
import CheckCircle from '../common/CheckCircle';
import { dueLabel, fmtDate, studentState } from '../../utils/format';

/** Student assignment card: course, type, deadline, status and acknowledgement. */
export default function AssignmentCard({ a, showCourse = true }) {
  const state = studentState(a);
  const isGroup = a.submission_type === 'GROUP';
  const value = a.acknowledged ? 100 : 0;
  return (
    <article className="card flex flex-col p-5 transition-shadow hover:shadow-pop/40">
      <div className="flex flex-wrap items-center gap-2">
        {showCourse && <Badge tone="slate">{a.course_code}</Badge>}
        <TypeBadge type={a.submission_type} />
        <span className="ml-auto"><StudentStateBadge state={state} /></span>
      </div>
      <h3 className="mt-3 min-w-0 text-base font-semibold leading-snug text-ink"><Link to={`/assignments/${a.id}`} className="hover:text-primary-700">{a.title}</Link></h3>
      <p className="mt-2 line-clamp-2 text-sm text-slate-600">{a.description || 'No description provided.'}</p>
      <dl className="mt-4 grid gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2"><UserRound className="h-3.5 w-3.5" aria-hidden="true" /><dt className="sr-only">Professor</dt><dd>{a.professor_name}</dd></div>
        <div className="flex items-start gap-2"><CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><dt className="sr-only">Deadline</dt><dd>Due {fmtDate(a.due_date)} <span className={state === 'overdue' ? 'font-medium text-rose-600' : ''}>({dueLabel(a.due_date)})</span></dd></div>
        {isGroup && <div className="flex items-center gap-2"><Users className="h-3.5 w-3.5" aria-hidden="true" /><dt className="sr-only">Group</dt><dd>{a.group_name ? `${a.group_name} · leader ${a.leader_name}` : 'Create or join a group to submit'}</dd></div>}
      </dl>
      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-slate-500">
            {a.acknowledged ? <><CheckCircle className="h-4 w-4" animate={false} />{isGroup ? `Acknowledged for all ${a.group_size} members` : 'You acknowledged'}</>
              : isGroup ? (a.group_name ? 'Waiting for the group leader' : 'No group yet') : 'Not acknowledged yet'}
          </span>
          <span className="font-medium text-ink">{value}%</span>
        </div>
        <ProgressBar value={value} label={`${a.title} acknowledgement`} />
      </div>
      <div className="mt-5 flex items-center gap-2 pt-1">
        <Link to={`/assignments/${a.id}`} className="btn btn-secondary btn-sm">View details</Link>
        <a href={a.onedrive_link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm"><ExternalLink className="h-3.5 w-3.5" />OneDrive</a>
      </div>
    </article>
  );
}
