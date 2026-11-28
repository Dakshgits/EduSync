import { useMemo, useState } from 'react';
import { GraduationCap, Search } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { analyticsApi, courseApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import DataTable from '../../components/common/DataTable';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import { Badge, RoleBadge } from '../../components/common/Badges';
import ProgressBar from '../../components/common/ProgressBar';

export default function StudentMonitoring() {
  const [course, setCourse] = useState('');
  const [q, setQ] = useState('');
  const courses = useAsync(() => courseApi.list(), []);
  const state = useAsync(() => analyticsApi.students(course || undefined), [course]);
  const rows = useMemo(() => (state.data || []).filter((s) => `${s.full_name} ${s.email} ${s.student_id}`.toLowerCase().includes(q.toLowerCase())), [state.data, q]);
  const cols = [
    { key: 'name', header: 'Student', render: (s) => <div className="min-w-[160px]"><p className="font-medium text-ink">{s.full_name}</p><p className="text-xs text-slate-500">{s.student_id} · {s.email}</p></div> },
    { key: 'course', header: 'Course', render: (s) => <Badge>{s.course_code}</Badge> },
    { key: 'group', header: 'Group', render: (s) => (s.group_name ? <span className="flex items-center gap-2 whitespace-nowrap">{s.group_name}<RoleBadge role={s.member_role} /></span> : <Badge>No group</Badge>) },
    { key: 'p', header: 'Assignments completed', render: (s) => <div className="flex min-w-[150px] items-center gap-2"><ProgressBar className="flex-1" value={s.assigned ? (100 * s.completed) / s.assigned : 0} /><span className="whitespace-nowrap text-xs text-slate-600">{s.completed}/{s.assigned}</span></div> },
  ];
  return (
    <>
      <PageHeader title="Students" subtitle="Per-student progress in your courses. Group work counts for a student once their leader has acknowledged it." />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input aria-label="Search students" className="input pl-9" placeholder="Search by name, email or student ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select aria-label="Filter by course" className="input sm:w-64" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All courses</option>{(courses.data || []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select>
      </div>
      <AsyncBoundary state={state}>
        {() => <DataTable columns={cols} rows={rows} rowKey={(s) => `${s.course_id}-${s.id}`} empty={<EmptyState icon={GraduationCap} title="No students found" message="Enrol students from a course page, or change the filters." />} />}
      </AsyncBoundary>
    </>
  );
}
