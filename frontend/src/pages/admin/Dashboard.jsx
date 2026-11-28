import { Link } from 'react-router-dom';
import { BookOpen, CalendarClock, CheckCheck, CircleDashed, ClipboardList, GraduationCap, History, Percent, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useAsync from '../../hooks/useAsync';
import { analyticsApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import DashboardCard from '../../components/common/DashboardCard';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import { Badge, TypeBadge } from '../../components/common/Badges';
import ProgressBar from '../../components/common/ProgressBar';
import { StatusDonut, CourseBars } from '../../components/charts/Charts';
import { ProfessorCourseCard } from '../../components/dashboard/CourseCard';
import { dueLabel, fmtDate, fmtDateTime, initials } from '../../utils/format';

export default function ProfessorDashboard() {
  const { user } = useAuth();
  const state = useAsync(() => analyticsApi.admin(), []);
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your courses and where every student and group stands."
        actions={<><Link to="/admin/courses" className="btn btn-secondary">Manage courses</Link><Link to="/admin/assignments/new" className="btn btn-primary"><Plus className="h-4 w-4" />New assignment</Link></>} />
      <AsyncBoundary state={state}>
        {(o) => (
          <div className="space-y-6">
            <div className="grid gap-4 lg:grid-cols-3">
              <section className="card flex items-center gap-4 p-5" aria-label="Your profile">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary-600 text-lg font-semibold text-white">{initials(user.full_name)}</span>
                <div className="min-w-0"><p className="truncate font-semibold">{user.full_name}</p><p className="truncate text-sm text-slate-500">{user.email}</p><Badge tone="indigo" className="mt-1">Professor</Badge></div>
              </section>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:col-span-2">
                <DashboardCard icon={BookOpen} label="Courses taught" value={o.totals.courses} />
                <DashboardCard icon={GraduationCap} label="Enrolled students" value={o.totals.students} tone="slate" hint="Across your courses" />
                <DashboardCard icon={ClipboardList} label="Assignments" value={o.totals.assignments} tone="slate" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              <DashboardCard icon={CheckCheck} label="Submitted" value={o.submissions.submitted} tone="emerald" hint="Students + groups that acknowledged" />
              <DashboardCard icon={CircleDashed} label="Pending" value={o.submissions.pending} tone="amber" hint={o.submissions.overdue ? `${o.submissions.overdue} overdue` : 'Waiting for acknowledgement'} />
              <DashboardCard icon={Percent} label="Completion" value={`${o.submissions.completion_percent}%`} tone="indigo" hint={`${o.submissions.submitted} of ${o.submissions.total} records`} />
            </div>

            <section aria-labelledby="co-h">
              <div className="mb-3 flex items-center justify-between"><h2 id="co-h" className="text-base font-semibold">Your courses</h2><Link to="/admin/courses" className="text-sm font-medium text-primary-600 hover:text-primary-700">Manage</Link></div>
              {o.courses.length === 0 ? <EmptyState icon={BookOpen} title="No courses yet" message="Create a course, enrol your students, then add assignments." action={<Link to="/admin/courses" className="btn btn-primary btn-sm">Create a course</Link>} />
                : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{o.courses.map((c) => <ProfessorCourseCard key={c.id} c={c} />)}</div>}
            </section>

            <div className="grid gap-6 lg:grid-cols-5">
              <section className="card p-5 lg:col-span-2" aria-labelledby="c1"><h2 id="c1" className="text-base font-semibold">Submission status</h2>
                <p className="mt-1 text-sm text-slate-500">Each student (individual) or group (group assignments) counts once.</p><StatusDonut submitted={o.submissions.submitted} pending={o.submissions.pending} overdue={o.submissions.overdue} /></section>
              <section className="card p-5 lg:col-span-3" aria-labelledby="c2"><h2 id="c2" className="text-base font-semibold">Course-wise analytics</h2>
                <p className="mt-1 text-sm text-slate-500">Submitted vs pending records per course.</p><CourseBars rows={o.courses} /></section>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="card" aria-labelledby="r1">
                <h2 id="r1" className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 text-base font-semibold"><History className="h-[18px] w-[18px] text-slate-400" />Recent acknowledgements</h2>
                {o.recent_activity.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">Nothing acknowledged yet.</p> : (
                  <ul className="divide-y divide-slate-100">{o.recent_activity.map((r) => (
                    <li key={r.id} className="px-5 py-3">
                      <p className="text-sm"><span className="font-medium">{r.user_name}</span> acknowledged <Link className="font-medium text-primary-700 hover:underline" to={`/admin/assignments/${r.assignment_id}`}>{r.assignment_title}</Link>{r.group_name && <span className="text-slate-500"> for {r.group_name}</span>}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">{r.course_code} · {fmtDateTime(r.confirmed_at)}<TypeBadge type={r.submission_type} />{r.late && <Badge tone="rose">Late</Badge>}</p>
                    </li>
                  ))}</ul>
                )}
              </section>
              <section className="card" aria-labelledby="r2">
                <h2 id="r2" className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 text-base font-semibold"><CalendarClock className="h-[18px] w-[18px] text-slate-400" />Upcoming deadlines</h2>
                {o.upcoming_deadlines.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No upcoming deadlines.</p> : (
                  <ul className="divide-y divide-slate-100">{o.upcoming_deadlines.map((d) => (
                    <li key={d.id}><Link to={`/admin/assignments/${d.id}`} className="block px-5 py-3 hover:bg-slate-50">
                      <div className="flex items-baseline justify-between gap-3"><p className="truncate text-sm font-medium">{d.title}</p><p className="shrink-0 text-xs text-slate-500">{d.course_code} · {fmtDate(d.due_date)} · {dueLabel(d.due_date)}</p></div>
                      <div className="mt-2 flex items-center gap-3"><ProgressBar className="flex-1" value={d.total ? (100 * d.acknowledged) / d.total : 0} /><span className="text-xs text-slate-500">{d.acknowledged}/{d.total} {d.submission_type === 'GROUP' ? 'groups' : 'students'}</span></div>
                    </Link></li>
                  ))}</ul>
                )}
              </section>
            </div>
          </div>
        )}
      </AsyncBoundary>
    </>
  );
}
