import { useMemo, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { assignmentApi, courseApi, submissionApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import SubmissionsTable from '../../components/dashboard/SubmissionsTable';
import InspectSubmissionModal from '../../components/dashboard/InspectSubmissionModal';

const EMPTY = { course_id: '', assignment_id: '', status: '' };

export default function SubmissionMonitor() {
  const [filters, setFilters] = useState(EMPTY);
  const [inspect, setInspect] = useState(null);
  const options = useAsync(async () => ({ courses: await courseApi.list(), assignments: await assignmentApi.list() }), []);
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const rows = useAsync(() => submissionApi.list(params), [filters.course_id, filters.assignment_id, filters.status]);
  const assignments = useMemo(() => (options.data?.assignments || []).filter((a) => !filters.course_id || String(a.course_id) === filters.course_id), [options.data, filters.course_id]);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value, ...(k === 'course_id' ? { assignment_id: '' } : {}) }));
  const active = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader title="Submissions" subtitle="Every student and group record in your courses, with its acknowledgement status." />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <select aria-label="Filter by course" className="input" value={filters.course_id} onChange={set('course_id')}><option value="">All courses</option>{(options.data?.courses || []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select>
        <select aria-label="Filter by assignment" className="input" value={filters.assignment_id} onChange={set('assignment_id')}><option value="">All assignments</option>{assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
        <select aria-label="Filter by status" className="input" value={filters.status} onChange={set('status')}><option value="">All statuses</option><option value="SUBMITTED">Submitted</option><option value="PENDING">Pending</option><option value="OVERDUE">Overdue</option></select>
      </div>
      <AsyncBoundary state={rows}>
        {(list) => <SubmissionsTable rows={list} onInspect={setInspect}
          empty={<EmptyState icon={FileCheck2} title="No submissions found" message={active ? 'No records match these filters.' : 'Records appear once assignments are given to students or groups.'}
            action={active ? <button className="btn btn-secondary btn-sm" onClick={() => setFilters(EMPTY)}>Clear filters</button> : null} />} />}
      </AsyncBoundary>
      <InspectSubmissionModal submissionId={inspect} onClose={() => setInspect(null)} />
    </>
  );
}
