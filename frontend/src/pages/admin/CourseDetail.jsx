import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Eye, GraduationCap, Pencil, Plus, Trash2, UserMinus, Users } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { assignmentApi, courseApi, groupApi } from '../../services';
import { errorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/common/DataTable';
import DashboardCard from '../../components/common/DashboardCard';
import ProgressBar from '../../components/common/ProgressBar';
import Field from '../../components/common/Field';
import { AsyncBoundary, EmptyState, Spinner } from '../../components/common/Feedback';
import { Badge, RoleBadge, TypeBadge } from '../../components/common/Badges';
import { StatusDonut } from '../../components/charts/Charts';
import ConfirmationModal from '../../components/modals/ConfirmationModal';
import CourseFormModal from '../../components/modals/CourseFormModal';
import { fmtDate } from '../../utils/format';

const TABS = [['overview', 'Overview'], ['assignments', 'Assignments'], ['students', 'Students'], ['groups', 'Groups']];

/** Professor's course page: overview analytics, assignments, student roster and groups. */
export default function ProfessorCourseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const state = useAsync(async () => {
    const [course, assignments, students, groups] = await Promise.all([courseApi.get(id), assignmentApi.list(id), courseApi.students(id), groupApi.list(id)]);
    return { course, assignments, students, groups };
  }, [id]);
  const [tab, setTab] = useState('overview');
  const [edit, setEdit] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [report, setReport] = useState(null);

  const run = async (fn, okMsg) => { setBusy(true); try { await fn(); if (okMsg) toast.success(okMsg); await state.reload(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } };

  const enroll = async (e) => {
    e.preventDefault();
    const identifiers = text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!identifiers.length) { toast.error('Enter at least one email or student ID'); return; }
    setEnrolling(true);
    try {
      const r = await courseApi.enroll(id, identifiers);
      setReport(r); setText('');
      toast.success(`${r.enrolled.length} student${r.enrolled.length === 1 ? '' : 's'} enrolled`);
      await state.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setEnrolling(false); }
  };

  return (
    <>
      <Link to="/admin/courses" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-ink"><ArrowLeft className="h-4 w-4" />All courses</Link>
      <AsyncBoundary state={state}>
        {({ course: c, assignments, students, groups }) => (
          <div className="space-y-6">
            <section className="card p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0"><p className="text-sm font-medium text-primary-700">{c.code}</p><h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
                  {c.description && <p className="mt-2 max-w-2xl text-sm text-slate-600">{c.description}</p>}</div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-secondary btn-sm" onClick={() => setEdit(true)}><Pencil className="h-3.5 w-3.5" />Edit</button>
                  <button className="btn btn-secondary btn-sm text-rose-600" onClick={() => setDelOpen(true)}><Trash2 className="h-3.5 w-3.5" />Delete</button>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-4 py-3 text-sm">
                <span className="text-slate-600">Student join code</span>
                <code className="rounded bg-white px-2 py-1 font-mono text-sm tracking-widest ring-1 ring-slate-200">{c.join_code}</code>
                <button className="btn btn-ghost btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(c.join_code); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { toast.error('Copy is not available in this browser'); } }}>
                  {copied ? <><Check className="h-3.5 w-3.5" />Copied</> : <><Copy className="h-3.5 w-3.5" />Copy</>}</button>
              </div>
            </section>

            <div role="tablist" aria-label="Course sections" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1">
              {TABS.map(([v, l]) => <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium ${tab === v ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{l}{v === 'students' ? ` (${students.length})` : v === 'assignments' ? ` (${assignments.length})` : v === 'groups' ? ` (${groups.length})` : ''}</button>)}
            </div>

            {tab === 'overview' && (
              <div className="space-y-6" role="tabpanel">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <DashboardCard icon={GraduationCap} label="Students" value={c.student_count} tone="slate" />
                  <DashboardCard icon={Users} label="Groups" value={c.group_count} tone="slate" />
                  <DashboardCard icon={Check} label="Submitted" value={c.submitted} tone="emerald" hint={`of ${c.total_submissions} records`} />
                  <DashboardCard icon={Eye} label="Completion" value={`${c.completion_percent}%`} hint={c.overdue ? `${c.overdue} overdue` : undefined} />
                </div>
                <div className="grid gap-6 lg:grid-cols-5">
                  <section className="card p-5 lg:col-span-2"><h2 className="text-base font-semibold">Submission status</h2><StatusDonut submitted={c.submitted} pending={c.pending} overdue={c.overdue} /></section>
                  <section className="card lg:col-span-3"><h2 className="border-b border-slate-100 px-5 py-4 text-base font-semibold">Assignment progress</h2>
                    {assignments.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">No assignments yet.</p> : (
                      <ul className="divide-y divide-slate-100">{assignments.map((a) => (
                        <li key={a.id}><Link to={`/admin/assignments/${a.id}`} className="block px-5 py-3 hover:bg-slate-50">
                          <div className="flex items-center justify-between gap-3"><p className="truncate text-sm font-medium">{a.title}</p><TypeBadge type={a.submission_type} /></div>
                          <div className="mt-2 flex items-center gap-3"><ProgressBar className="flex-1" value={a.progress_percent} /><span className="whitespace-nowrap text-xs text-slate-500">{a.acknowledged}/{a.total} {a.submission_type === 'GROUP' ? 'groups' : 'students'} · {a.progress_percent}%</span></div>
                        </Link></li>
                      ))}</ul>
                    )}
                  </section>
                </div>
              </div>
            )}

            {tab === 'assignments' && (
              <div role="tabpanel" className="space-y-4">
                <div className="flex justify-end"><Link to={`/admin/assignments/new?course=${c.id}`} className="btn btn-primary btn-sm"><Plus className="h-4 w-4" />New assignment</Link></div>
                <DataTable rows={assignments} onRowClick={(a) => navigate(`/admin/assignments/${a.id}`)}
                  empty={<EmptyState title="No assignments in this course" message="Create one and choose who receives it." action={<Link to={`/admin/assignments/new?course=${c.id}`} className="btn btn-primary btn-sm">New assignment</Link>} />}
                  columns={[
                    { key: 't', header: 'Assignment', render: (a) => <div className="min-w-[160px]"><p className="font-medium text-ink">{a.title}</p><p className="text-xs text-slate-500">Due {fmtDate(a.due_date)}</p></div> },
                    { key: 'type', header: 'Type', render: (a) => <TypeBadge type={a.submission_type} /> },
                    { key: 'p', header: 'Progress', render: (a) => <div className="flex min-w-[150px] items-center gap-2"><ProgressBar className="flex-1" value={a.progress_percent} /><span className="whitespace-nowrap text-xs">{a.acknowledged}/{a.total}</span></div> },
                    { key: 'o', header: 'Overdue', render: (a) => (a.overdue ? <Badge tone="rose">{a.overdue}</Badge> : '—') },
                  ]} />
              </div>
            )}

            {tab === 'students' && (
              <div role="tabpanel" className="space-y-4">
                <form onSubmit={enroll} className="card p-5" noValidate>
                  <Field label="Enrol students" hint="Paste emails or student IDs, separated by commas, spaces or new lines.">
                    {(p) => <textarea {...p} rows={2} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="aarav.sharma@student.edusync.demo, S2024002" />}
                  </Field>
                  <button className="btn btn-primary btn-sm mt-3" disabled={enrolling}>{enrolling ? <Spinner className="!text-white" /> : <Plus className="h-4 w-4" />}Enrol</button>
                  {report && (report.not_found.length > 0 || report.already_enrolled.length > 0) && (
                    <div className="mt-3 space-y-1 text-xs" role="status">
                      {report.already_enrolled.length > 0 && <p className="text-slate-600">Already enrolled: {report.already_enrolled.map((s) => s.full_name).join(', ')}</p>}
                      {report.not_found.length > 0 && <p className="text-rose-600">No student found for: {report.not_found.join(', ')}</p>}
                    </div>
                  )}
                </form>
                <DataTable rows={students} empty={<EmptyState icon={GraduationCap} title="No students enrolled" message="Enrol students above, or share the join code." />}
                  columns={[
                    { key: 'n', header: 'Student', render: (s) => <div className="min-w-[160px]"><p className="font-medium text-ink">{s.full_name}</p><p className="text-xs text-slate-500">{s.student_id} · {s.email}</p></div> },
                    { key: 'g', header: 'Group', render: (s) => (s.group_name ? <span className="flex items-center gap-2 whitespace-nowrap">{s.group_name}<RoleBadge role={s.member_role} /></span> : <Badge>No group</Badge>) },
                    { key: 'p', header: 'Completed', render: (s) => <div className="flex min-w-[130px] items-center gap-2"><ProgressBar className="flex-1" value={s.assigned ? (100 * s.completed) / s.assigned : 0} /><span className="whitespace-nowrap text-xs">{s.completed}/{s.assigned}</span></div> },
                    { key: 'x', header: <span className="sr-only">Remove</span>, render: (s) => <button className="btn btn-ghost btn-sm text-rose-600 hover:bg-rose-50" aria-label={`Remove ${s.full_name} from course`} onClick={() => setRemoving(s)}><UserMinus className="h-4 w-4" /></button> },
                  ]} />
              </div>
            )}

            {tab === 'groups' && (
              <div role="tabpanel">
                <DataTable rows={groups} empty={<EmptyState icon={Users} title="No groups yet" message="Students create groups from their course page." />}
                  columns={[
                    { key: 'n', header: 'Group', render: (g) => <span className="font-medium text-ink">{g.group_name}</span> },
                    { key: 'l', header: 'Leader', render: (g) => g.leader_name || '—' },
                    { key: 'm', header: 'Members', render: (g) => g.member_count },
                    { key: 'a', header: 'Group assignments', render: (g) => <div className="flex min-w-[140px] items-center gap-2"><ProgressBar className="flex-1" value={g.progress_percent} /><span className="whitespace-nowrap text-xs">{g.submitted}/{g.assigned}</span></div> },
                  ]} />
              </div>
            )}

            <CourseFormModal open={edit} course={c} onClose={() => setEdit(false)} onSaved={state.reload} />
            <ConfirmationModal open={delOpen} busy={busy} danger title="Delete course" confirmLabel="Delete course" cancelLabel="Keep course" onClose={() => setDelOpen(false)}
              onConfirm={() => run(async () => { await courseApi.remove(id); navigate('/admin/courses', { replace: true }); }, 'Course deleted')}
              message={`Delete ${c.code}? This permanently removes its enrolments, ${c.group_count} group${c.group_count === 1 ? '' : 's'}, ${c.assignment_count} assignment${c.assignment_count === 1 ? '' : 's'} and ${c.total_submissions} submission record${c.total_submissions === 1 ? '' : 's'}. This can’t be undone.`} />
            <ConfirmationModal open={!!removing} busy={busy} danger title="Remove student" confirmLabel="Remove" cancelLabel="Keep" onClose={() => setRemoving(null)}
              onConfirm={() => run(async () => { await courseApi.unenroll(id, removing.id); setRemoving(null); }, 'Student removed')}
              message={removing ? `Remove ${removing.full_name} from ${c.code}? Their unacknowledged assignments are removed. Students in a group or with acknowledged work can’t be removed.` : ''} />
          </div>
        )}
      </AsyncBoundary>
    </>
  );
}
