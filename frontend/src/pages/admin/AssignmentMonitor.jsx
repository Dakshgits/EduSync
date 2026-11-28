import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, CheckCheck, CircleDashed, AlertTriangle, ExternalLink, Pencil, Users } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { assignmentApi, submissionApi } from '../../services';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import { Badge, TypeBadge } from '../../components/common/Badges';
import DashboardCard from '../../components/common/DashboardCard';
import ProgressBar from '../../components/common/ProgressBar';
import SubmissionsTable from '../../components/dashboard/SubmissionsTable';
import InspectSubmissionModal from '../../components/dashboard/InspectSubmissionModal';
import { dueLabel, fmtDateTime } from '../../utils/format';

const FILTERS = [['', 'All'], ['SUBMITTED', 'Submitted'], ['PENDING', 'Pending'], ['OVERDUE', 'Overdue']];

/** Professor view of one assignment: totals plus every student's / group's status, filterable by status. */
export default function AssignmentMonitor() {
  const { id } = useParams();
  const [status, setStatus] = useState('');
  const [inspect, setInspect] = useState(null);
  const head = useAsync(() => assignmentApi.get(id), [id]);
  const rows = useAsync(() => submissionApi.list({ assignment_id: id, ...(status ? { status } : {}) }), [id, status]);
  const refresh = () => { head.reload(); rows.reload(); };

  return (
    <>
      <Link to="/admin/assignments" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-ink"><ArrowLeft className="h-4 w-4" />All assignments</Link>
      <AsyncBoundary state={head}>
        {(a) => {
          const unit = a.submission_type === 'GROUP' ? 'groups' : 'students';
          return (
            <div className="space-y-6">
              <section className="card p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2"><Link to={`/admin/courses/${a.course_id}`} className="text-sm font-medium text-primary-700 hover:underline">{a.course_code} · {a.course_title}</Link><TypeBadge type={a.submission_type} /></div>
                    <h1 className="text-xl font-semibold tracking-tight">{a.title}</h1>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                      <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-4 w-4" />Due {fmtDateTime(a.due_date)} ({dueLabel(a.due_date)})</span>
                      <Badge tone={a.target_type === 'ALL' ? 'indigo' : 'slate'}><Users className="h-3 w-3" />{a.target_type === 'ALL' ? `All ${unit}` : `${a.total} selected ${unit}`}</Badge>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <a href={a.onedrive_link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm"><ExternalLink className="h-3.5 w-3.5" />OneDrive link</a>
                    <Link to={`/admin/assignments/${a.id}/edit`} className="btn btn-secondary btn-sm"><Pencil className="h-3.5 w-3.5" />Edit</Link>
                  </div>
                </div>
                {a.description && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{a.description}</p>}
                <div className="mt-5">
                  <div className="mb-1.5 flex items-baseline justify-between text-sm"><span className="text-slate-600"><span className="text-lg font-semibold text-ink">{a.acknowledged}/{a.total}</span> {unit} acknowledged</span><span className="font-medium">{a.progress_percent}%</span></div>
                  <ProgressBar value={a.progress_percent} tall label="Assignment progress" />
                  {a.submission_type === 'GROUP' && <p className="mt-2 text-xs text-slate-500">Each group counts once, whatever its size. The leader’s acknowledgement covers all of its members.</p>}
                </div>
              </section>

              <div className="grid gap-4 sm:grid-cols-3">
                <DashboardCard icon={CheckCheck} label="Submitted" value={a.acknowledged} tone="emerald" />
                <DashboardCard icon={CircleDashed} label="Pending" value={a.pending} tone="amber" />
                <DashboardCard icon={AlertTriangle} label="Overdue" value={a.overdue} tone="rose" />
              </div>

              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">{a.submission_type === 'GROUP' ? 'Group submissions' : 'Student submissions'}</h2>
                  <div className="flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Filter by status">
                    {FILTERS.map(([v, l]) => <button key={v} onClick={() => setStatus(v)} aria-pressed={status === v} className={`rounded-md px-3 py-1.5 text-xs font-medium ${status === v ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{l}</button>)}
                  </div>
                </div>
                <AsyncBoundary state={rows} skeleton={<div className="card h-40 animate-pulse" />}>
                  {(list) => <SubmissionsTable rows={list} showAssignment={false} onInspect={setInspect}
                    empty={<EmptyState title="No records to show" message={status ? 'Nothing matches this status.' : `No ${unit} have been assigned this work yet.`} />} />}
                </AsyncBoundary>
              </section>
              <InspectSubmissionModal submissionId={inspect} onClose={() => { setInspect(null); refresh(); }} />
            </div>
          );
        }}
      </AsyncBoundary>
    </>
  );
}
