import useAsync from '../../hooks/useAsync';
import { analyticsApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import DataTable from '../../components/common/DataTable';
import { AsyncBoundary } from '../../components/common/Feedback';
import ProgressBar from '../../components/common/ProgressBar';
import { TypeBadge } from '../../components/common/Badges';
import { AssignmentBars, CourseBars, GroupProgressBars, StatusDonut } from '../../components/charts/Charts';
import { fmtDate } from '../../utils/format';

export default function Analytics() {
  const state = useAsync(async () => {
    const [overview, assignments, groups] = await Promise.all([analyticsApi.admin(), analyticsApi.assignments(), analyticsApi.groups()]);
    return { overview, assignments, groups };
  }, []);
  const cols = [
    { key: 'title', header: 'Assignment', render: (a) => <div className="min-w-[160px]"><p className="font-medium text-ink">{a.title}</p><p className="text-xs text-slate-500">{a.course_code} · due {fmtDate(a.due_date)}</p></div> },
    { key: 'type', header: 'Type', render: (a) => <TypeBadge type={a.submission_type} /> },
    { key: 'total', header: 'Records', render: (a) => a.total },
    { key: 'sub', header: 'Submitted', render: (a) => a.acknowledged },
    { key: 'pend', header: 'Pending', render: (a) => a.pending },
    { key: 'over', header: 'Overdue', render: (a) => a.overdue },
    { key: 'pct', header: 'Completion', render: (a) => <div className="flex min-w-[130px] items-center gap-2"><ProgressBar className="flex-1" value={a.progress_percent} /><span className="w-10 text-right text-xs">{a.progress_percent}%</span></div> },
  ];
  return (
    <>
      <PageHeader title="Analytics" subtitle="Calculated live from submission records. Each student or group counts once." />
      <AsyncBoundary state={state}>
        {({ overview: o, assignments, groups }) => (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-5">
              <section className="card p-5 lg:col-span-2"><h2 className="text-base font-semibold">Overall completion</h2><p className="mt-1 text-sm text-slate-500"><span className="font-medium text-ink">{o.submissions.completion_percent}%</span> of {o.submissions.total} records submitted</p><StatusDonut submitted={o.submissions.submitted} pending={o.submissions.pending} overdue={o.submissions.overdue} /></section>
              <section className="card p-5 lg:col-span-3"><h2 className="text-base font-semibold">Course-wise submissions</h2><p className="mt-1 text-sm text-slate-500">Submitted vs pending records in each course.</p><CourseBars rows={o.courses} /></section>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="card p-5"><h2 className="text-base font-semibold">Assignment-wise submissions</h2><p className="mt-1 text-sm text-slate-500">Students (individual) or groups (group) per assignment.</p><AssignmentBars rows={assignments} /></section>
              <section className="card p-5"><h2 className="text-base font-semibold">Group-wise progress</h2><p className="mt-1 text-sm text-slate-500">Share of each group’s assignments its leader has acknowledged.</p><GroupProgressBars rows={groups} /></section>
            </div>
            <section><h2 className="mb-3 text-base font-semibold">Assignment breakdown</h2><DataTable columns={cols} rows={assignments} /></section>
          </div>
        )}
      </AsyncBoundary>
    </>
  );
}
