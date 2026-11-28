import { useState } from 'react';
import { Users } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { courseApi, groupApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import DataTable from '../../components/common/DataTable';
import { AsyncBoundary, EmptyState, Skeleton } from '../../components/common/Feedback';
import { Badge, RoleBadge, StudentStateBadge } from '../../components/common/Badges';
import ProgressBar from '../../components/common/ProgressBar';
import Modal from '../../components/modals/Modal';
import InspectSubmissionModal from '../../components/dashboard/InspectSubmissionModal';
import { fmtDate, recordState } from '../../utils/format';

function GroupDetail({ id, onClose, onInspect }) {
  const state = useAsync(() => (id ? groupApi.get(id) : Promise.resolve(null)), [id]);
  return (
    <Modal open={!!id} onClose={onClose} title={state.data ? `${state.data.group_name} · ${state.data.course_code}` : 'Group'} size="xl">
      <AsyncBoundary state={state} skeleton={<Skeleton className="h-48 w-full" />}>
        {(g) => g && (
          <div className="space-y-6">
            <section><h3 className="mb-2 text-sm font-semibold">Members ({g.members.length})</h3>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{g.members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-2.5"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{m.full_name}</p><p className="truncate text-xs text-slate-500">{m.student_id} · {m.email}</p></div><RoleBadge role={m.member_role} /></li>))}</ul></section>
            <section><h3 className="mb-2 text-sm font-semibold">Group assignments</h3>
              {g.submissions.length === 0 ? <p className="text-sm text-slate-500">No group assignments for this group yet.</p> : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{g.submissions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-48"><p className="truncate text-sm font-medium">{s.assignment_title}</p><p className="text-xs text-slate-500">{s.acknowledged_at ? `Acknowledged by ${s.acknowledged_by_name}` : `Due ${fmtDate(s.due_date)}`}</p></div>
                    <StudentStateBadge state={recordState(s)} /><button className="btn btn-secondary btn-sm" onClick={() => onInspect(s.id)}>Record</button>
                  </li>))}</ul>)}
            </section>
          </div>
        )}
      </AsyncBoundary>
    </Modal>
  );
}

export default function GroupMonitoring() {
  const [course, setCourse] = useState('');
  const courses = useAsync(() => courseApi.list(), []);
  const state = useAsync(() => groupApi.list(course || undefined), [course]);
  const [open, setOpen] = useState(null);
  const [inspect, setInspect] = useState(null);
  const cols = [
    { key: 'name', header: 'Group', render: (g) => <div className="min-w-[140px]"><p className="font-medium text-ink">{g.group_name}</p><p className="text-xs text-slate-500">Created {fmtDate(g.created_at)}</p></div> },
    { key: 'course', header: 'Course', render: (g) => <Badge>{g.course_code}</Badge> },
    { key: 'leader', header: 'Leader', render: (g) => g.leader_name || '—' },
    { key: 'members', header: 'Members', render: (g) => g.member_count },
    { key: 'progress', header: 'Group assignments acknowledged', render: (g) => <div className="flex min-w-[160px] items-center gap-2"><ProgressBar className="flex-1" value={g.progress_percent} /><span className="whitespace-nowrap text-xs text-slate-600">{g.submitted}/{g.assigned}</span></div> },
  ];
  return (
    <>
      <PageHeader title="Groups" subtitle="Groups in your courses. Select one to see its members and submission records." />
      <div className="mb-5"><select aria-label="Filter by course" className="input sm:w-72" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All courses</option>{(courses.data || []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></div>
      <AsyncBoundary state={state}>
        {(rows) => <DataTable columns={cols} rows={rows} onRowClick={(g) => setOpen(g.id)} empty={<EmptyState icon={Users} title="No groups yet" message="Groups appear here when students create them in a course." />} />}
      </AsyncBoundary>
      <GroupDetail id={open} onClose={() => setOpen(null)} onInspect={setInspect} />
      <InspectSubmissionModal submissionId={inspect} onClose={() => setInspect(null)} />
    </>
  );
}
