import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardList, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { assignmentApi, courseApi } from '../../services';
import { errorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import PageHeader from '../../components/common/PageHeader';
import DataTable from '../../components/common/DataTable';
import { AsyncBoundary, EmptyState } from '../../components/common/Feedback';
import { Badge, TypeBadge } from '../../components/common/Badges';
import ProgressBar from '../../components/common/ProgressBar';
import ConfirmationModal from '../../components/modals/ConfirmationModal';
import { fmtDate } from '../../utils/format';

export default function ManageAssignments() {
  const toast = useToast();
  const navigate = useNavigate();
  const state = useAsync(async () => ({ list: await assignmentApi.list(), courses: await courseApi.list() }), []);
  const [course, setCourse] = useState('');
  const [type, setType] = useState('');
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => (state.data?.list || []).filter((a) => (!course || String(a.course_id) === course) && (!type || a.submission_type === type)), [state.data, course, type]);

  const remove = async () => {
    setBusy(true);
    try { await assignmentApi.remove(del.id); toast.success(`“${del.title}” was deleted`); setDel(null); await state.reload(); }
    catch (e) { toast.error(errorMessage(e)); setDel(null); } finally { setBusy(false); }
  };

  const cols = [
    { key: 'title', header: 'Assignment', render: (a) => <div className="min-w-[180px]"><p className="font-medium text-ink">{a.title}</p><p className="text-xs text-slate-500">{a.course_code} · {a.course_title}</p></div> },
    { key: 'type', header: 'Type', render: (a) => <TypeBadge type={a.submission_type} /> },
    { key: 'due', header: 'Deadline', render: (a) => <span className="whitespace-nowrap">{fmtDate(a.due_date)}</span> },
    { key: 'target', header: 'Assigned to', render: (a) => <Badge tone={a.target_type === 'ALL' ? 'indigo' : 'slate'}>{a.target_type === 'ALL' ? (a.submission_type === 'GROUP' ? 'All groups' : 'All students') : `${a.total} selected`}</Badge> },
    { key: 'progress', header: 'Submitted', render: (a) => (
      <div className="min-w-[150px]"><p className="mb-1.5 text-xs text-slate-500">{a.acknowledged}/{a.total} {a.submission_type === 'GROUP' ? 'groups' : 'students'}{a.overdue ? ` · ${a.overdue} overdue` : ''}</p><ProgressBar value={a.progress_percent} /></div>) },
    { key: 'actions', header: <span className="sr-only">Actions</span>, render: (a) => (
      <div className="flex justify-end gap-1">
        <Link to={`/admin/assignments/${a.id}`} className="btn btn-ghost btn-sm" aria-label={`Monitor ${a.title}`}><Eye className="h-4 w-4" /></Link>
        <Link to={`/admin/assignments/${a.id}/edit`} className="btn btn-ghost btn-sm" aria-label={`Edit ${a.title}`}><Pencil className="h-4 w-4" /></Link>
        <button className="btn btn-ghost btn-sm text-rose-600 hover:bg-rose-50" aria-label={`Delete ${a.title}`} onClick={() => setDel(a)}><Trash2 className="h-4 w-4" /></button>
      </div>) },
  ];

  return (
    <>
      <PageHeader title="Assignments" subtitle="Create, edit and monitor assignments across your courses." actions={<Link to="/admin/assignments/new" className="btn btn-primary"><Plus className="h-4 w-4" />New assignment</Link>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <select aria-label="Filter by course" className="input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All courses</option>{(state.data?.courses || []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select>
        <select aria-label="Filter by type" className="input" value={type} onChange={(e) => setType(e.target.value)}><option value="">Individual and group</option><option value="INDIVIDUAL">Individual</option><option value="GROUP">Group</option></select>
      </div>
      <AsyncBoundary state={state}>
        {() => <DataTable columns={cols} rows={rows} onRowClick={(a) => navigate(`/admin/assignments/${a.id}`)}
          empty={<EmptyState icon={ClipboardList} title="No assignments" message="Create an assignment and choose its course, type and recipients." action={<Link to="/admin/assignments/new" className="btn btn-primary btn-sm">New assignment</Link>} />} />}
      </AsyncBoundary>
      <ConfirmationModal open={!!del} busy={busy} danger title="Delete assignment" confirmLabel="Delete assignment" cancelLabel="Keep assignment" onClose={() => setDel(null)} onConfirm={remove}
        message={del ? `Delete “${del.title}”? This permanently removes its ${del.total} submission record${del.total === 1 ? '' : 's'} (${del.acknowledged} acknowledged). This can’t be undone.` : ''} />
    </>
  );
}
