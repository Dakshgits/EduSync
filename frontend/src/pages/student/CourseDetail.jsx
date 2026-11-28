import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Search, UserRound, Users } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { assignmentApi, courseApi, groupApi } from '../../services';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import ProgressBar from '../../components/common/ProgressBar';
import { RoleBadge } from '../../components/common/Badges';
import AssignmentCard from '../../components/dashboard/AssignmentCard';
import { initials, studentState } from '../../utils/format';

const FILTERS = [['all', 'All'], ['pending', 'Pending'], ['submitted', 'Submitted'], ['overdue', 'Overdue']];

/** Course-specific assignment page for a student. */
export default function StudentCourseDetail() {
  const { courseId } = useParams();
  const state = useAsync(async () => {
    const [course, assignments, group] = await Promise.all([courseApi.get(courseId), assignmentApi.list(courseId), groupApi.mine(courseId)]);
    return { course, assignments, group };
  }, [courseId]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const list = useMemo(() => (state.data?.assignments || []).filter((a) => {
    const s = studentState(a);
    const match = filter === 'all' || (filter === 'submitted' ? s === 'submitted' || s === 'late' : s === filter);
    return match && `${a.title} ${a.description}`.toLowerCase().includes(q.toLowerCase());
  }), [state.data, q, filter]);

  return (
    <>
      <Link to="/courses" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-ink"><ArrowLeft className="h-4 w-4" />All courses</Link>
      <AsyncBoundary state={state}>
        {({ course: c, assignments, group }) => (
          <div className="space-y-6">
            <section className="card p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-primary-700">{c.code}</p>
                  <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><UserRound className="h-4 w-4" aria-hidden="true" />{c.professor_name}</p>
                  {c.description && <p className="mt-3 max-w-2xl text-sm text-slate-600">{c.description}</p>}
                </div>
                <div className="w-full sm:w-64">
                  <div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>{c.completed} of {c.total_assignments} completed</span><span className="font-medium text-ink">{c.progress_percent}%</span></div>
                  <ProgressBar value={c.progress_percent} tall label="Course progress" />
                  <p className="mt-2 text-xs text-slate-500">{c.pending} pending{c.overdue ? ` · ${c.overdue} overdue` : ''}</p>
                </div>
              </div>
            </section>

            <section className="card p-5" aria-labelledby="grp-h">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="grp-h" className="flex items-center gap-2 text-base font-semibold"><Users className="h-[18px] w-[18px] text-slate-400" />Your group in {c.code}</h2>
                {group ? <Link to={`/courses/${c.id}/group`} className="btn btn-secondary btn-sm">Manage group</Link> : <Link to={`/courses/${c.id}/group/create`} className="btn btn-primary btn-sm">Create a group</Link>}
              </div>
              {group ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <div className="flex -space-x-2">{group.members.slice(0, 6).map((m) => <span key={m.id} title={m.full_name} className="grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-primary-100 text-xs font-semibold text-primary-700">{initials(m.full_name)}</span>)}</div>
                  <p className="text-sm"><span className="font-medium">{group.group_name}</span> <span className="text-slate-500">· {group.members.length} member{group.members.length === 1 ? '' : 's'}</span></p>
                  <RoleBadge role={group.my_role} />
                  {group.my_role !== 'LEADER' && <p className="text-xs text-slate-500">Leader: {group.members.find((m) => m.member_role === 'LEADER')?.full_name}. Only the leader acknowledges group assignments.</p>}
                </div>
              ) : <p className="mt-2 text-sm text-slate-600">You’re not in a group for this course. Group assignments need one: create a group or accept an <Link to="/invitations" className="font-medium text-primary-600 hover:underline">invitation</Link>.</p>}
            </section>

            <section aria-labelledby="as-h">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 id="as-h" className="text-base font-semibold">Assignments</h2>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input aria-label="Search assignments" className="input pl-9 sm:w-60" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                  <div className="flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Filter by status">
                    {FILTERS.map(([v, l]) => <button key={v} onClick={() => setFilter(v)} aria-pressed={filter === v} className={`rounded-md px-3 py-1.5 text-xs font-medium ${filter === v ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{l}</button>)}
                  </div>
                </div>
              </div>
              {list.length === 0 ? <EmptyState icon={ClipboardList} title={assignments.length ? 'No assignments match' : 'No assignments yet'} message={assignments.length ? 'Try another filter or search.' : 'Your professor hasn’t assigned anything in this course yet.'} />
                : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.map((a) => <AssignmentCard key={a.id} a={a} showCourse={false} />)}</div>}
            </section>
          </div>
        )}
      </AsyncBoundary>
    </>
  );
}
