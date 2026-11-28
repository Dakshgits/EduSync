import { greetName } from '../../utils/format';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookOpen, CalendarClock, CheckCheck, ClipboardList, Hourglass, Plus, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useAsync from '../../hooks/useAsync';
import { analyticsApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import DashboardCard from '../../components/common/DashboardCard';
import ProgressBar from '../../components/common/ProgressBar';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import { Badge, RoleBadge, TypeBadge } from '../../components/common/Badges';
import { StudentCourseCard } from '../../components/dashboard/CourseCard';
import JoinCourseModal from '../../components/modals/JoinCourseModal';
import { dueLabel, fmtDate, initials } from '../../utils/format';

export default function StudentDashboard() {
  const { user } = useAuth();
  const state = useAsync(() => analyticsApi.student(), []);
  const [joinOpen, setJoinOpen] = useState(false);

  return (
    <>
      <PageHeader title={`Welcome back, ${greetName(user.full_name)}`} subtitle="Your courses, deadlines and what still needs acknowledging."
        actions={<button className="btn btn-secondary" onClick={() => setJoinOpen(true)}><Plus className="h-4 w-4" />Join a course</button>} />
      <AsyncBoundary state={state}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid gap-4 lg:grid-cols-3">
              <section className="card flex items-center gap-4 p-5" aria-label="Your profile">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary-600 text-lg font-semibold text-white">{initials(user.full_name)}</span>
                <div className="min-w-0"><p className="truncate font-semibold">{user.full_name}</p><p className="truncate text-sm text-slate-500">{user.email}</p><p className="text-xs text-slate-500">Student ID {user.student_id}</p></div>
              </section>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:col-span-2 lg:grid-cols-4">
                <DashboardCard icon={BookOpen} label="Courses" value={d.totals.courses} />
                <DashboardCard icon={ClipboardList} label="Assignments" value={d.totals.assignments} tone="slate" />
                <DashboardCard icon={CheckCheck} label="Completed" value={d.totals.completed} tone="emerald" />
                <DashboardCard icon={Hourglass} label="Pending" value={d.totals.pending} tone="amber" hint={d.totals.overdue ? `${d.totals.overdue} overdue` : undefined} />
              </div>
            </div>

            <section className="card p-5" aria-label="Overall progress">
              <div className="mb-2 flex items-baseline justify-between"><h2 className="text-base font-semibold">Overall progress</h2><span className="text-sm font-medium">{d.totals.progress_percent}%</span></div>
              <ProgressBar value={d.totals.progress_percent} tall label="Overall progress" />
              <p className="mt-2 text-xs text-slate-500">{d.totals.completed} of {d.totals.assignments} assignments acknowledged across all courses.</p>
            </section>

            {d.pending_acknowledgements.length > 0 && (
              <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-5" aria-labelledby="pa-h">
                <h2 id="pa-h" className="flex items-center gap-2 text-base font-semibold text-amber-900"><AlertCircle className="h-[18px] w-[18px]" />Waiting for your acknowledgement</h2>
                <p className="mt-1 text-sm text-amber-900/80">Upload to OneDrive, then confirm in EduSync. For group work this is your job because you are the leader.</p>
                <ul className="mt-3 divide-y divide-amber-200/70">
                  {d.pending_acknowledgements.map((p) => (
                    <li key={p.id}><Link to={`/assignments/${p.id}`} className="flex flex-wrap items-center gap-2 py-2.5 hover:text-primary-700">
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.title}</span><span className="block text-xs text-slate-600">{p.course_code}{p.group_name ? ` · ${p.group_name}` : ''} · {fmtDate(p.due_date)} ({dueLabel(p.due_date)})</span></span>
                      <TypeBadge type={p.submission_type} />{p.is_overdue && <Badge tone="rose">Overdue</Badge>}
                    </Link></li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby="co-h">
              <div className="mb-3 flex items-center justify-between"><h2 id="co-h" className="text-base font-semibold">My courses</h2><Link to="/courses" className="text-sm font-medium text-primary-600 hover:text-primary-700">All courses</Link></div>
              {d.courses.length === 0 ? (
                <EmptyState icon={BookOpen} title="You’re not enrolled in any course yet" message="Your professor can enrol you, or you can join with the course join code." action={<button className="btn btn-primary btn-sm" onClick={() => setJoinOpen(true)}>Join a course</button>} />
              ) : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.courses.map((c) => <StudentCourseCard key={c.id} c={c} />)}</div>}
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <section className="card" aria-labelledby="up-h">
                <h2 id="up-h" className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 text-base font-semibold"><CalendarClock className="h-[18px] w-[18px] text-slate-400" />Upcoming deadlines</h2>
                {d.upcoming_deadlines.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">Nothing due. Nice work.</p> : (
                  <ul className="divide-y divide-slate-100">{d.upcoming_deadlines.map((a) => (
                    <li key={a.id}><Link to={`/assignments/${a.id}`} className="block px-5 py-3 hover:bg-slate-50"><p className="truncate text-sm font-medium">{a.title}</p><p className="text-xs text-slate-500">{a.course_code} · {fmtDate(a.due_date)} · {dueLabel(a.due_date)}</p></Link></li>
                  ))}</ul>
                )}
              </section>
              <section className="card" aria-labelledby="re-h">
                <h2 id="re-h" className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 text-base font-semibold"><ClipboardList className="h-[18px] w-[18px] text-slate-400" />Recent assignments</h2>
                {d.recent_assignments.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No assignments yet.</p> : (
                  <ul className="divide-y divide-slate-100">{d.recent_assignments.map((a) => (
                    <li key={a.id}><Link to={`/assignments/${a.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{a.title}</span><span className="block text-xs text-slate-500">{a.course_code} · posted {fmtDate(a.created_at)}</span></span>{a.acked ? <Badge tone="emerald">Done</Badge> : a.is_overdue ? <Badge tone="rose">Overdue</Badge> : <Badge tone="amber">Pending</Badge>}</Link></li>
                  ))}</ul>
                )}
              </section>
              <section className="card" aria-labelledby="gr-h">
                <h2 id="gr-h" className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 text-base font-semibold"><Users className="h-[18px] w-[18px] text-slate-400" />My groups</h2>
                {d.groups.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">You’re not in any group yet. Open a course to create one.</p> : (
                  <ul className="divide-y divide-slate-100">{d.groups.map((g) => (
                    <li key={g.id}><Link to={`/courses/${g.course_id}/group`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{g.group_name}</span><span className="block text-xs text-slate-500">{g.course_code} · {g.member_count} member{g.member_count === 1 ? '' : 's'}</span></span><RoleBadge role={g.member_role} /></Link></li>
                  ))}</ul>
                )}
              </section>
            </div>
          </div>
        )}
      </AsyncBoundary>
      <JoinCourseModal open={joinOpen} onClose={() => setJoinOpen(false)} onJoined={state.reload} />
    </>
  );
}
